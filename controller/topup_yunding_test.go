package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/internal/mowan/yunding"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupYundingControllerTestEnv(t *testing.T) (*gorm.DB, *model.User) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	t.Setenv("SQL_DSN", "")
	t.Setenv("LOG_SQL_DSN", "")

	oldDB := model.DB
	oldLogDB := model.LOG_DB
	oldMainDBType := common.MainDatabaseType()
	oldLogDBType := common.LogDatabaseType()
	oldMaster := common.IsMasterNode
	oldSQLitePath := common.SQLitePath
	oldMemoryCache := common.MemoryCacheEnabled
	oldRedis := common.RedisEnabled
	oldQuotaPerUnit := common.QuotaPerUnit
	oldDisplayType := operation_setting.GetGeneralSetting().QuotaDisplayType
	oldUSDExchangeRate := operation_setting.USDExchangeRate
	oldServerAddr := system_setting.ServerAddress
	oldCustomCallback := operation_setting.CustomCallbackAddress
	oldYundingCfg := setting.GetYundingConfig()
	oldHTTPClient := yundingHTTPClient
	common.OptionMapRWMutex.RLock()
	oldOptionMap := make(map[string]string, len(common.OptionMap))
	for k, v := range common.OptionMap {
		oldOptionMap[k] = v
	}
	common.OptionMapRWMutex.RUnlock()

	common.IsMasterNode = true
	common.MemoryCacheEnabled = false
	common.RedisEnabled = false
	common.SQLitePath = filepath.Join(t.TempDir(), "yunding.db")
	require.NoError(t, model.InitDB())
	db := model.DB
	model.LOG_DB = db
	require.NoError(t, model.MigrateYunding(db))
	model.InitOptionMap()

	confirmPaymentComplianceForTest(t)

	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	operation_setting.USDExchangeRate = 7.3
	system_setting.ServerAddress = "https://mw.example.com"
	operation_setting.CustomCallbackAddress = ""
	setting.SetYundingConfig(setting.YundingConfig{
		Enabled:      true,
		GatewayUrl:   "https://pay.example.com",
		MerchantCode: "MCH001",
		ApiKey:       "unit_test_yunding_secret_key",
		NotifyUrl:    "",
		CallbackIPs:  "8.217.165.200",
		UnitPrice:    7.3,
		MinTopUp:     1,
		PayMethods: []constant.YundingPayMethod{
			{Name: "Alipay", Icon: "SiAlipay", Code: "8019"},
		},
	})

	t.Cleanup(func() {
		if sqlDB, err := db.DB(); err == nil {
			_ = sqlDB.Close()
		}
		model.DB = oldDB
		model.LOG_DB = oldLogDB
		common.SetMainDatabaseType(oldMainDBType)
		common.SetLogDatabaseType(oldLogDBType)
		common.IsMasterNode = oldMaster
		common.SQLitePath = oldSQLitePath
		common.MemoryCacheEnabled = oldMemoryCache
		common.RedisEnabled = oldRedis
		common.QuotaPerUnit = oldQuotaPerUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplayType
		operation_setting.USDExchangeRate = oldUSDExchangeRate
		system_setting.ServerAddress = oldServerAddr
		operation_setting.CustomCallbackAddress = oldCustomCallback
		setting.SetYundingConfig(oldYundingCfg)
		yundingHTTPClient = oldHTTPClient
		common.OptionMapRWMutex.Lock()
		common.OptionMap = oldOptionMap
		common.OptionMapRWMutex.Unlock()
	})

	user := &model.User{
		Id:       42,
		Username: "yunding_tester",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Quota:    100,
	}
	require.NoError(t, db.Create(user).Error)
	return db, user
}

func setYundingTestGatewayURL(raw string) {
	cfg := setting.GetYundingConfig()
	cfg.GatewayUrl = raw
	setting.SetYundingConfig(cfg)
}

func TestYundingTopUpAndNotifyFlow(t *testing.T) {
	db, user := setupYundingControllerTestEnv(t)

	var remoteMode atomic.Int32 // 0=ok, 1=business error (APIError), 2=HTTP 502 uncertain error
	var capturedChannelCode string
	var capturedNotifyURL string

	remoteSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req map[string]string
		require.NoError(t, common.DecodeJson(r.Body, &req))
		require.True(t, yunding.Verify(req, req["sign"], setting.GetYundingConfig().ApiKey))
		capturedChannelCode = req["code"]
		capturedNotifyURL = req["notifyUrl"]

		switch remoteMode.Load() {
		case 1:
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":41006,"msg":"channel error"}`))
		case 2:
			w.WriteHeader(http.StatusBadGateway)
			_, _ = w.Write([]byte("upstream timeout"))
		default:
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/pay?tag=abc","orderNo":"YDREMOTE001"}}`))
		}
	}))
	defer remoteSrv.Close()

	setYundingTestGatewayURL(remoteSrv.URL)
	yundingHTTPClient = remoteSrv.Client()
	apiKey := setting.GetYundingConfig().ApiKey

	// 1. Amount calculation
	recAmt := httptest.NewRecorder()
	ctxAmt, _ := gin.CreateTestContext(recAmt)
	ctxAmt.Set("id", user.Id)
	ctxAmt.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/amount", strings.NewReader(`{"amount":10}`))
	ctxAmt.Request.Header.Set("Content-Type", "application/json")
	RequestYundingAmount(ctxAmt)
	require.Equal(t, http.StatusOK, recAmt.Code)
	var amtResp map[string]any
	require.NoError(t, common.Unmarshal(recAmt.Body.Bytes(), &amtResp))
	assert.Equal(t, "success", amtResp["message"])
	assert.Equal(t, "73.00", amtResp["data"])

	// 2. Create top-up order
	recPay := httptest.NewRecorder()
	ctxPay, _ := gin.CreateTestContext(recPay)
	ctxPay.Set("id", user.Id)
	ctxPay.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":10,"pay_method_index":0}`))
	ctxPay.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxPay)
	require.Equal(t, http.StatusOK, recPay.Code)

	var payResp struct {
		Message string `json:"message"`
		Data    struct {
			PaymentURL string `json:"payment_url"`
			OrderID    string `json:"order_id"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recPay.Body.Bytes(), &payResp))
	require.Equal(t, "success", payResp.Message)
	assert.Equal(t, "https://cashier.example.com/pay?tag=abc", payResp.Data.PaymentURL)
	assert.True(t, strings.HasPrefix(payResp.Data.OrderID, yundingTopUpTradePrefix))
	assert.Equal(t, "8019", capturedChannelCode)
	assert.Equal(t, "https://mw.example.com/api/yunding/notify", capturedNotifyURL)

	// 3. Reject imprecise callback amount (72.999 != 73.00)
	impreciseParams := map[string]string{
		"merchantOrderNo": payResp.Data.OrderID,
		"orderNo":         "YDREMOTE001",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "72.999",
	}
	impreciseParams["sign"] = yunding.Sign(impreciseParams, apiKey)
	impreciseBytes, err := common.Marshal(impreciseParams)
	require.NoError(t, err)

	recImprecise := httptest.NewRecorder()
	ctxImprecise, _ := gin.CreateTestContext(recImprecise)
	ctxImprecise.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(impreciseBytes))
	ctxImprecise.Request.Header.Set("Content-Type", "application/json")
	ctxImprecise.Request.RemoteAddr = "8.217.165.200:54320"
	YundingNotify(ctxImprecise)
	assert.Equal(t, "fail", recImprecise.Body.String())

	// 4. Callback rejected for disallowed IP
	notifyParams := map[string]string{
		"merchantOrderNo": payResp.Data.OrderID,
		"orderNo":         "YDREMOTE001",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "73",
	}
	notifyParams["sign"] = yunding.Sign(notifyParams, apiKey)
	notifyBytes, err := common.Marshal(notifyParams)
	require.NoError(t, err)

	recBadIP := httptest.NewRecorder()
	ctxBadIP, _ := gin.CreateTestContext(recBadIP)
	ctxBadIP.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(notifyBytes))
	ctxBadIP.Request.Header.Set("Content-Type", "application/json")
	ctxBadIP.Request.RemoteAddr = "1.2.3.4:12345"
	YundingNotify(ctxBadIP)
	assert.Equal(t, "fail", recBadIP.Body.String())

	// 5. Callback accepted for allowed IP via POST form even with URL query params
	formValues := url.Values{}
	for k, v := range notifyParams {
		formValues.Set(k, v)
	}
	recOK := httptest.NewRecorder()
	ctxOK, _ := gin.CreateTestContext(recOK)
	ctxOK.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify?source=prod", strings.NewReader(formValues.Encode()))
	ctxOK.Request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	ctxOK.Request.RemoteAddr = "8.217.165.200:54321"
	YundingNotify(ctxOK)
	assert.Equal(t, "success", recOK.Body.String())

	var reloadedUser model.User
	require.NoError(t, db.Where("id = ?", user.Id).First(&reloadedUser).Error)
	assert.Equal(t, 100+10*500000, reloadedUser.Quota)

	topUp := model.GetTopUpByTradeNo(payResp.Data.OrderID)
	require.NotNil(t, topUp)
	assert.Equal(t, common.TopUpStatusSuccess, topUp.Status)

	// 6. Duplicate callback stays idempotent
	recDup := httptest.NewRecorder()
	ctxDup, _ := gin.CreateTestContext(recDup)
	ctxDup.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(notifyBytes))
	ctxDup.Request.Header.Set("Content-Type", "application/json")
	ctxDup.Request.RemoteAddr = "8.217.165.200:54322"
	YundingNotify(ctxDup)
	assert.Equal(t, "success", recDup.Body.String())
	require.NoError(t, db.Where("id = ?", user.Id).First(&reloadedUser).Error)
	assert.Equal(t, 100+10*500000, reloadedUser.Quota)

	// 7. Explicit remote API rejection marks pending order failed
	remoteMode.Store(1)
	recFail := httptest.NewRecorder()
	ctxFail, _ := gin.CreateTestContext(recFail)
	ctxFail.Set("id", user.Id)
	ctxFail.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":5,"pay_method_index":0}`))
	ctxFail.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxFail)
	var failResp map[string]any
	require.NoError(t, common.Unmarshal(recFail.Body.Bytes(), &failResp))
	assert.Equal(t, "error", failResp["message"])

	var failedCount int64
	require.NoError(t, db.Model(&model.TopUp{}).Where("user_id = ? AND status = ?", user.Id, common.TopUpStatusFailed).Count(&failedCount).Error)
	assert.Equal(t, int64(1), failedCount)

	// 8. Uncertain transport/HTTP 502 error keeps order pending so later callback can still settle it
	remoteMode.Store(2)
	recUncertain := httptest.NewRecorder()
	ctxUncertain, _ := gin.CreateTestContext(recUncertain)
	ctxUncertain.Set("id", user.Id)
	ctxUncertain.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":2,"pay_method_index":0}`))
	ctxUncertain.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxUncertain)

	var pendingOrder model.TopUp
	require.NoError(t, db.Where("user_id = ? AND status = ?", user.Id, common.TopUpStatusPending).First(&pendingOrder).Error)
	assert.Equal(t, int64(2), pendingOrder.Amount)

	lateParams := map[string]string{
		"merchantOrderNo": pendingOrder.TradeNo,
		"orderNo":         "YDREMOTE002",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "14.60",
	}
	lateParams["sign"] = yunding.Sign(lateParams, apiKey)
	lateBytes, err := common.Marshal(lateParams)
	require.NoError(t, err)
	recLate := httptest.NewRecorder()
	ctxLate, _ := gin.CreateTestContext(recLate)
	ctxLate.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(lateBytes))
	ctxLate.Request.Header.Set("Content-Type", "application/json")
	ctxLate.Request.RemoteAddr = "8.217.165.200:54323"
	YundingNotify(ctxLate)
	assert.Equal(t, "success", recLate.Body.String())

	settled := model.GetTopUpByTradeNo(pendingOrder.TradeNo)
	require.NotNil(t, settled)
	assert.Equal(t, common.TopUpStatusSuccess, settled.Status)
}

func TestYundingTokensModeRequiresExactUnitMultiple(t *testing.T) {
	_, user := setupYundingControllerTestEnv(t)
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeTokens

	remoteSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/tokens","orderNo":"YDTOK001"}}`))
	}))
	defer remoteSrv.Close()
	setYundingTestGatewayURL(remoteSrv.URL)
	yundingHTTPClient = remoteSrv.Client()

	// Reject non-multiple of QuotaPerUnit (750000 % 500000 != 0)
	recBadAmt := httptest.NewRecorder()
	ctxBadAmt, _ := gin.CreateTestContext(recBadAmt)
	ctxBadAmt.Set("id", user.Id)
	ctxBadAmt.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/amount", strings.NewReader(`{"amount":750000}`))
	ctxBadAmt.Request.Header.Set("Content-Type", "application/json")
	RequestYundingAmount(ctxBadAmt)
	var badResp map[string]any
	require.NoError(t, common.Unmarshal(recBadAmt.Body.Bytes(), &badResp))
	assert.Equal(t, "error", badResp["message"])

	recBadPay := httptest.NewRecorder()
	ctxBadPay, _ := gin.CreateTestContext(recBadPay)
	ctxBadPay.Set("id", user.Id)
	ctxBadPay.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":750000,"pay_method_index":0}`))
	ctxBadPay.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxBadPay)
	require.NoError(t, common.Unmarshal(recBadPay.Body.Bytes(), &badResp))
	assert.Equal(t, "error", badResp["message"])

	// Accept exact multiple (1000000 = 2 units = 14.60 CNY)
	recGoodPay := httptest.NewRecorder()
	ctxGoodPay, _ := gin.CreateTestContext(recGoodPay)
	ctxGoodPay.Set("id", user.Id)
	ctxGoodPay.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":1000000,"pay_method_index":0}`))
	ctxGoodPay.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxGoodPay)
	var goodResp struct {
		Message string `json:"message"`
		Data    struct {
			OrderID string `json:"order_id"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recGoodPay.Body.Bytes(), &goodResp))
	require.Equal(t, "success", goodResp.Message)

	order := model.GetTopUpByTradeNo(goodResp.Data.OrderID)
	require.NotNil(t, order)
	assert.Equal(t, int64(2), order.Amount)
	assert.InDelta(t, 14.60, order.Money, 0.0001)
}

func TestYundingSubscriptionAndNotifyFlow(t *testing.T) {
	db, user := setupYundingControllerTestEnv(t)
	operation_setting.USDExchangeRate = 7.3

	plan := &model.SubscriptionPlan{
		Id:            7,
		Title:         "Pro Monthly",
		PriceAmount:   100.00,
		Currency:      "USD",
		DurationUnit:  model.SubscriptionDurationMonth,
		DurationValue: 1,
		Enabled:       true,
		TotalAmount:   5000000,
	}
	require.NoError(t, db.Create(plan).Error)

	apiKey := setting.GetYundingConfig().ApiKey
	remoteSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req map[string]string
		require.NoError(t, common.DecodeJson(r.Body, &req))
		require.True(t, yunding.Verify(req, req["sign"], apiKey))
		assert.Equal(t, "730.00", req["amount"])
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/sub","orderNo":"YDSUBREMOTE001"}}`))
	}))
	defer remoteSrv.Close()

	setYundingTestGatewayURL(remoteSrv.URL)
	yundingHTTPClient = remoteSrv.Client()

	recSub := httptest.NewRecorder()
	ctxSub, _ := gin.CreateTestContext(recSub)
	ctxSub.Set("id", user.Id)
	ctxSub.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/yunding/pay", strings.NewReader(`{"plan_id":7,"pay_method_index":0}`))
	ctxSub.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestYundingPay(ctxSub)
	require.Equal(t, http.StatusOK, recSub.Code)

	var subResp struct {
		Message string `json:"message"`
		Data    struct {
			PaymentURL string `json:"payment_url"`
			OrderID    string `json:"order_id"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recSub.Body.Bytes(), &subResp))
	require.Equal(t, "success", subResp.Message)
	assert.Equal(t, "https://cashier.example.com/sub", subResp.Data.PaymentURL)
	assert.True(t, strings.HasPrefix(subResp.Data.OrderID, yundingSubscriptionTradePrefix))

	createdOrder := model.GetSubscriptionOrderByTradeNo(subResp.Data.OrderID)
	require.NotNil(t, createdOrder)
	assert.InDelta(t, 730.00, createdOrder.Money, 0.0001)

	// Changing USDExchangeRate after order creation must not break in-flight callback settlement
	operation_setting.USDExchangeRate = 8.0

	// Reject amount mismatch callback (including imprecise 729.999)
	for _, badAmt := range []string{"100", "729.999"} {
		badParams := map[string]string{
			"merchantOrderNo": subResp.Data.OrderID,
			"orderNo":         "YDSUBREMOTE001",
			"orderType":       yunding.OrderStatusSuccess,
			"origAmount":      badAmt,
		}
		badParams["sign"] = yunding.Sign(badParams, apiKey)
		badBytes, err := common.Marshal(badParams)
		require.NoError(t, err)

		recBadAmt := httptest.NewRecorder()
		ctxBadAmt, _ := gin.CreateTestContext(recBadAmt)
		ctxBadAmt.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(badBytes))
		ctxBadAmt.Request.Header.Set("Content-Type", "application/json")
		ctxBadAmt.Request.RemoteAddr = "8.217.165.200:55555"
		YundingNotify(ctxBadAmt)
		assert.Equal(t, "fail", recBadAmt.Body.String())
	}

	// Accept valid callback matching frozen CNY order amount
	okParams := map[string]string{
		"merchantOrderNo": subResp.Data.OrderID,
		"orderNo":         "YDSUBREMOTE001",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "730",
	}
	okParams["sign"] = yunding.Sign(okParams, apiKey)
	okBytes, err := common.Marshal(okParams)
	require.NoError(t, err)

	recOK := httptest.NewRecorder()
	ctxOK, _ := gin.CreateTestContext(recOK)
	ctxOK.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(okBytes))
	ctxOK.Request.Header.Set("Content-Type", "application/json")
	ctxOK.Request.RemoteAddr = "8.217.165.200:55556"
	YundingNotify(ctxOK)
	assert.Equal(t, "success", recOK.Body.String())

	var subCount int64
	require.NoError(t, db.Model(&model.UserSubscription{}).Where("user_id = ? AND plan_id = ?", user.Id, plan.Id).Count(&subCount).Error)
	assert.Equal(t, int64(1), subCount)

	order := model.GetSubscriptionOrderByTradeNo(subResp.Data.OrderID)
	require.NotNil(t, order)
	assert.Equal(t, common.TopUpStatusSuccess, order.Status)
}

func TestYundingAdminSaveComplianceAndTopUpInfo(t *testing.T) {
	_, _ = setupYundingControllerTestEnv(t)

	// 1. Atomic save validates bad gateway URL and bad callback IPs
	recBad := httptest.NewRecorder()
	ctxBad, _ := gin.CreateTestContext(recBad)
	ctxBad.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "https://user:pass@pay.example.com",
		"merchant_code": "MCH001",
		"api_key": "secret1",
		"callback_ips": "8.217.165.200",
		"unit_price": 7.3,
		"min_topup": 1,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\"}]"
	}`))
	ctxBad.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxBad)
	var resp map[string]any
	require.NoError(t, common.Unmarshal(recBad.Body.Bytes(), &resp))
	assert.Equal(t, false, resp["success"])

	// 2. Atomic save persists all fields and blank api_key preserves previous secret
	recSave1 := httptest.NewRecorder()
	ctxSave1, _ := gin.CreateTestContext(recSave1)
	ctxSave1.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "https://gw.example.com",
		"merchant_code": "MCH999",
		"api_key": "rotated_secret_key",
		"notify_url": "https://mw.example.com/api/yunding/notify",
		"callback_ips": "8.217.165.200",
		"unit_price": 7.5,
		"min_topup": 2,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\",\"min_topup\":20}]"
	}`))
	ctxSave1.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxSave1)
	require.NoError(t, common.Unmarshal(recSave1.Body.Bytes(), &resp))
	assert.Equal(t, true, resp["success"])
	assert.Equal(t, "rotated_secret_key", setting.GetYundingConfig().ApiKey)

	recSave2 := httptest.NewRecorder()
	ctxSave2, _ := gin.CreateTestContext(recSave2)
	ctxSave2.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "https://gw.example.com",
		"merchant_code": "MCH999",
		"api_key": "",
		"notify_url": "",
		"callback_ips": "8.217.165.200",
		"unit_price": 7.6,
		"min_topup": 2,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\",\"min_topup\":20}]"
	}`))
	ctxSave2.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxSave2)
	require.NoError(t, common.Unmarshal(recSave2.Body.Bytes(), &resp))
	assert.Equal(t, true, resp["success"])
	assert.Equal(t, "rotated_secret_key", setting.GetYundingConfig().ApiKey)
	assert.InDelta(t, 7.6, setting.GetYundingConfig().UnitPrice, 0.0001)

	// 3. GetOptions exposes YundingKeyConfigured and YundingDefaultNotifyUrl without exposing raw key
	recOpts := httptest.NewRecorder()
	ctxOpts, _ := gin.CreateTestContext(recOpts)
	ctxOpts.Request = httptest.NewRequest(http.MethodGet, "/api/option/", nil)
	GetOptions(ctxOpts)
	var optResp struct {
		Success bool `json:"success"`
		Data    []struct {
			Key   string `json:"key"`
			Value string `json:"value"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recOpts.Body.Bytes(), &optResp))
	require.True(t, optResp.Success)
	optMap := make(map[string]string, len(optResp.Data))
	for _, item := range optResp.Data {
		optMap[item.Key] = item.Value
	}
	assert.NotContains(t, optMap, "YundingApiKey")
	assert.Equal(t, "true", optMap["YundingKeyConfigured"])
	assert.Equal(t, "https://mw.example.com/api/yunding/notify", optMap["YundingDefaultNotifyUrl"])

	// 4. Compliance gate blocks enabling via both UpdateOption and SaveYundingConfig
	operation_setting.GetPaymentSetting().ComplianceConfirmed = false
	recGate1 := httptest.NewRecorder()
	ctxGate1, _ := gin.CreateTestContext(recGate1)
	ctxGate1.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(`{"key":"YundingEnabled","value":"true"}`))
	ctxGate1.Request.Header.Set("Content-Type", "application/json")
	UpdateOption(ctxGate1)
	require.NoError(t, common.Unmarshal(recGate1.Body.Bytes(), &resp))
	assert.Equal(t, false, resp["success"])

	recGate2 := httptest.NewRecorder()
	ctxGate2, _ := gin.CreateTestContext(recGate2)
	ctxGate2.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "https://gw.example.com",
		"merchant_code": "MCH999",
		"api_key": "",
		"unit_price": 7.6,
		"min_topup": 2,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\"}]"
	}`))
	ctxGate2.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxGate2)
	require.NoError(t, common.Unmarshal(recGate2.Body.Bytes(), &resp))
	assert.Equal(t, false, resp["success"])

	// 5. GetTopUpInfo does not leak default Epay methods when Epay is disabled
	confirmPaymentComplianceForTest(t)
	oldPayAddr, oldEpayID, oldEpayKey := operation_setting.PayAddress, operation_setting.EpayId, operation_setting.EpayKey
	t.Cleanup(func() {
		operation_setting.PayAddress = oldPayAddr
		operation_setting.EpayId = oldEpayID
		operation_setting.EpayKey = oldEpayKey
	})
	operation_setting.PayAddress = ""
	operation_setting.EpayId = ""
	operation_setting.EpayKey = ""

	recInfo := httptest.NewRecorder()
	ctxInfo, _ := gin.CreateTestContext(recInfo)
	ctxInfo.Request = httptest.NewRequest(http.MethodGet, "/api/user/topup/info", nil)
	GetTopUpInfo(ctxInfo)
	var infoResp struct {
		Success bool `json:"success"`
		Data    struct {
			EnableOnlineTopup  bool                `json:"enable_online_topup"`
			EnableYundingTopup bool                `json:"enable_yunding_topup"`
			PayMethods         []map[string]string `json:"pay_methods"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recInfo.Body.Bytes(), &infoResp))
	require.True(t, infoResp.Success)
	assert.False(t, infoResp.Data.EnableOnlineTopup)
	assert.True(t, infoResp.Data.EnableYundingTopup)
	assert.Empty(t, infoResp.Data.PayMethods)
}

func TestYundingQuoteSnapshotConsistency(t *testing.T) {
	cfg := setting.YundingConfig{
		Enabled:   true,
		UnitPrice: 7.3,
		MinTopUp:  1,
		PayMethods: []constant.YundingPayMethod{
			{Name: "Alipay", Code: "8019", MinTopUp: 10, MaxTopUp: 100},
		},
	}

	usdQuote, err := quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeUSD, 500000, 7.3, 10, &cfg.PayMethods[0], "default")
	require.NoError(t, err)
	assert.Equal(t, int64(10), usdQuote.normalizedAmount)
	assert.Equal(t, 5000000, usdQuote.creditedQuota)
	assert.Equal(t, "73.00", usdQuote.payMoney.StringFixed(2))

	// Channel payable CNY limits apply across USD/CNY/TOKENS modes
	_, err = quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeUSD, 500000, 7.3, 1, &cfg.PayMethods[0], "default")
	require.Error(t, err)
	_, err = quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeUSD, 500000, 7.3, 20, &cfg.PayMethods[0], "default")
	require.Error(t, err)

	// Without a specific channel (live preview), gateway-only quote succeeds even outside channel limits
	previewQuote, err := quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeUSD, 500000, 7.3, 1, nil, "default")
	require.NoError(t, err)
	assert.Equal(t, "7.30", previewQuote.payMoney.StringFixed(2))

	cnyCfg := cfg
	cnyCfg.UnitPrice = 6.7
	cnyQuote, err := quoteYundingTopUp(cnyCfg, operation_setting.QuotaDisplayTypeCNY, 500000, 6.7, 100, &cnyCfg.PayMethods[0], "default")
	require.NoError(t, err)
	assert.Equal(t, int64(15), cnyQuote.normalizedAmount)
	assert.Equal(t, 7462687, cnyQuote.creditedQuota)
	assert.Equal(t, "100.00", cnyQuote.payMoney.StringFixed(2))

	_, err = quoteYundingTopUp(cnyCfg, operation_setting.QuotaDisplayTypeCNY, 500000, 6.7, 9, &cnyCfg.PayMethods[0], "default")
	require.Error(t, err)
	_, err = quoteYundingTopUp(cnyCfg, operation_setting.QuotaDisplayTypeCNY, 500000, 6.7, 101, &cnyCfg.PayMethods[0], "default")
	require.Error(t, err)

	_, err = quoteYundingTopUp(cnyCfg, operation_setting.QuotaDisplayTypeCNY, 500000, 0, 100, &cnyCfg.PayMethods[0], "default")
	require.Error(t, err)

	tokensQuote, err := quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeTokens, 500000, 7.3, 1000000, &cfg.PayMethods[0], "default")
	require.NoError(t, err)
	assert.Equal(t, int64(2), tokensQuote.normalizedAmount)
	assert.Equal(t, 1000000, tokensQuote.creditedQuota)
	assert.Equal(t, "14.60", tokensQuote.payMoney.StringFixed(2))

	// 500,000 tokens = $1 -> ¥7.30 < ¥10 channel minimum
	_, err = quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeTokens, 500000, 7.3, 500000, &cfg.PayMethods[0], "default")
	require.Error(t, err)

	_, err = quoteYundingTopUp(cfg, operation_setting.QuotaDisplayTypeTokens, 500000, 7.3, 1250000, &cfg.PayMethods[0], "default")
	require.Error(t, err)
}

func TestYundingPayMethodCodePriorityAndRejection(t *testing.T) {
	db, user := setupYundingControllerTestEnv(t)

	var seenCodes []string
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req map[string]string
		require.NoError(t, common.DecodeJson(r.Body, &req))
		seenCodes = append(seenCodes, req["code"])
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/pay/code-test","orderNo":"YD_CODE_TEST"}}`))
	}))
	defer gw.Close()

	cfg := setting.GetYundingConfig()
	cfg.GatewayUrl = gw.URL
	cfg.PayMethods = []constant.YundingPayMethod{
		{Name: "WeChat", Icon: "SiWechat", Code: "8020"},
		{Name: "Alipay", Icon: "SiAlipay", Code: "8019"},
	}
	setting.SetYundingConfig(cfg)
	yundingHTTPClient = gw.Client()

	// Top-up: explicit code "8019" must win over stale pay_method_index 0 ("8020")
	recTopUp := httptest.NewRecorder()
	ctxTopUp, _ := gin.CreateTestContext(recTopUp)
	ctxTopUp.Set("id", user.Id)
	ctxTopUp.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":10,"pay_method_index":0,"pay_method_code":"8019"}`))
	ctxTopUp.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxTopUp)
	var topUpResp struct {
		Message string `json:"message"`
	}
	require.NoError(t, common.Unmarshal(recTopUp.Body.Bytes(), &topUpResp))
	require.Equal(t, "success", topUpResp.Message)
	require.Equal(t, []string{"8019"}, seenCodes)

	// Top-up: removed/unknown pay_method_code must be rejected instead of falling back to index 0
	recBadCode := httptest.NewRecorder()
	ctxBadCode, _ := gin.CreateTestContext(recBadCode)
	ctxBadCode.Set("id", user.Id)
	ctxBadCode.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":10,"pay_method_index":0,"pay_method_code":"9999"}`))
	ctxBadCode.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxBadCode)
	require.NoError(t, common.Unmarshal(recBadCode.Body.Bytes(), &topUpResp))
	assert.NotEqual(t, "success", topUpResp.Message)
	assert.Len(t, seenCodes, 1)

	// Subscription: explicit code "8019" wins over stale index 0, unknown code is rejected
	plan := &model.SubscriptionPlan{
		Id:            8,
		Title:         "Code Priority Plan",
		PriceAmount:   10,
		Currency:      "CNY",
		DurationUnit:  model.SubscriptionDurationMonth,
		DurationValue: 1,
		TotalAmount:   1000000,
		Enabled:       true,
	}
	require.NoError(t, db.Create(plan).Error)

	recSub := httptest.NewRecorder()
	ctxSub, _ := gin.CreateTestContext(recSub)
	ctxSub.Set("id", user.Id)
	ctxSub.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/yunding/pay", strings.NewReader(`{"plan_id":8,"pay_method_index":0,"pay_method_code":"8019"}`))
	ctxSub.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestYundingPay(ctxSub)
	var subResp struct {
		Message string `json:"message"`
	}
	require.NoError(t, common.Unmarshal(recSub.Body.Bytes(), &subResp))
	require.Equal(t, "success", subResp.Message)
	require.Equal(t, []string{"8019", "8019"}, seenCodes)

	recSubBad := httptest.NewRecorder()
	ctxSubBad, _ := gin.CreateTestContext(recSubBad)
	ctxSubBad.Set("id", user.Id)
	ctxSubBad.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/yunding/pay", strings.NewReader(`{"plan_id":8,"pay_method_index":0,"pay_method_code":"9999"}`))
	ctxSubBad.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestYundingPay(ctxSubBad)
	require.NoError(t, common.Unmarshal(recSubBad.Body.Bytes(), &subResp))
	assert.NotEqual(t, "success", subResp.Message)
	assert.Len(t, seenCodes, 2)
}

func TestYundingPartialSaveDuplicateCodeAndDBReloadSafety(t *testing.T) {
	db, _ := setupYundingControllerTestEnv(t)

	// 1. Persist initial valid configuration
	recInit := httptest.NewRecorder()
	ctxInit, _ := gin.CreateTestContext(recInit)
	ctxInit.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "https://gw.example.com",
		"merchant_code": "MCH100",
		"api_key": "initial_secret_key",
		"callback_ips": "8.217.165.200",
		"unit_price": 7.3,
		"min_topup": 1,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\"}]"
	}`))
	ctxInit.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxInit)
	var resp map[string]any
	require.NoError(t, common.Unmarshal(recInit.Body.Bytes(), &resp))
	require.Equal(t, true, resp["success"])

	// 2. Partial saves from two admins do not clobber each other
	recPartA := httptest.NewRecorder()
	ctxPartA, _ := gin.CreateTestContext(recPartA)
	ctxPartA.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{"unit_price": 8.5}`))
	ctxPartA.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxPartA)
	require.NoError(t, common.Unmarshal(recPartA.Body.Bytes(), &resp))
	require.Equal(t, true, resp["success"])

	recPartB := httptest.NewRecorder()
	ctxPartB, _ := gin.CreateTestContext(recPartB)
	ctxPartB.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{"callback_ips": "10.0.0.1"}`))
	ctxPartB.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxPartB)
	require.NoError(t, common.Unmarshal(recPartB.Body.Bytes(), &resp))
	require.Equal(t, true, resp["success"])

	mergedCfg := setting.GetYundingConfig()
	assert.True(t, mergedCfg.Enabled)
	assert.Equal(t, "https://gw.example.com", mergedCfg.GatewayUrl)
	assert.Equal(t, "MCH100", mergedCfg.MerchantCode)
	assert.Equal(t, "initial_secret_key", mergedCfg.ApiKey)
	assert.InDelta(t, 8.5, mergedCfg.UnitPrice, 0.0001)
	assert.Equal(t, "10.0.0.1", mergedCfg.CallbackIPs)

	// 3. Reject duplicate channel codes and remote plaintext http gateway URL
	recDup := httptest.NewRecorder()
	ctxDup, _ := gin.CreateTestContext(recDup)
	ctxDup.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"pay_methods": "[{\"name\":\"Alipay 1\",\"code\":\"8019\"},{\"name\":\"Alipay 2\",\"code\":\"8019\"}]"
	}`))
	ctxDup.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxDup)
	require.NoError(t, common.Unmarshal(recDup.Body.Bytes(), &resp))
	assert.Equal(t, false, resp["success"])

	recHTTP := httptest.NewRecorder()
	ctxHTTP, _ := gin.CreateTestContext(recHTTP)
	ctxHTTP.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"gateway_url": "http://gw.example.com"
	}`))
	ctxHTTP.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxHTTP)
	require.NoError(t, common.Unmarshal(recHTTP.Body.Bytes(), &resp))
	assert.Equal(t, false, resp["success"])

	// 4. Single-key UpdateOption enforces transactional validation
	require.Error(t, model.UpdateOption("YundingCallbackIPs", "not-an-ip"))
	assert.Equal(t, "10.0.0.1", setting.GetYundingConfig().CallbackIPs)

	// 5. Corrupt DB row on cold start fails closed instead of silently enabling defaults
	require.NoError(t, db.Model(&model.Option{}).Where("key = ?", "YundingUnitPrice").Update("value", "corrupt-number").Error)
	model.InitOptionMap()
	assert.False(t, setting.GetYundingConfig().Enabled)

	// 6. Repair DB row and delete YundingCallbackIPs -> reload restores enabled state and resets deleted key
	require.NoError(t, db.Model(&model.Option{}).Where("key = ?", "YundingUnitPrice").Update("value", "8.5").Error)
	require.NoError(t, db.Where("key = ?", "YundingCallbackIPs").Delete(&model.Option{}).Error)
	model.InitOptionMap()
	reloaded := setting.GetYundingConfig()
	assert.True(t, reloaded.Enabled)
	assert.InDelta(t, 8.5, reloaded.UnitPrice, 0.0001)
	assert.Empty(t, reloaded.CallbackIPs)
}

func TestYundingCNYDisplayDirectRechargeAndManualComplete(t *testing.T) {
	db, user := setupYundingControllerTestEnv(t)

	var seenAmounts []string
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req map[string]string
		require.NoError(t, common.DecodeJson(r.Body, &req))
		require.True(t, yunding.Verify(req, req["sign"], setting.GetYundingConfig().ApiKey))
		seenAmounts = append(seenAmounts, req["amount"])
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/pay/cny","orderNo":"YDCNY001"}}`))
	}))
	defer gw.Close()

	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeCNY
	operation_setting.USDExchangeRate = 6.7
	cfg := setting.GetYundingConfig()
	cfg.GatewayUrl = gw.URL
	cfg.UnitPrice = 6.7
	cfg.MinTopUp = 1
	setting.SetYundingConfig(cfg)
	yundingHTTPClient = gw.Client()
	apiKey := cfg.ApiKey

	// 1. Amount preview in CNY mode: preset/custom 100 means ¥100.00 RMB directly
	recAmt := httptest.NewRecorder()
	ctxAmt, _ := gin.CreateTestContext(recAmt)
	ctxAmt.Set("id", user.Id)
	ctxAmt.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/amount", strings.NewReader(`{"amount":100,"pay_method_code":"8019"}`))
	ctxAmt.Request.Header.Set("Content-Type", "application/json")
	RequestYundingAmount(ctxAmt)
	var amtResp struct {
		Message string `json:"message"`
		Data    string `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recAmt.Body.Bytes(), &amtResp))
	require.Equal(t, "success", amtResp.Message)
	assert.Equal(t, "100.00", amtResp.Data)

	// 2. Create ¥100 order -> gateway receives "100.00", extension table records exact 7,462,687 quota
	recPay := httptest.NewRecorder()
	ctxPay, _ := gin.CreateTestContext(recPay)
	ctxPay.Set("id", user.Id)
	ctxPay.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":100,"pay_method_code":"8019"}`))
	ctxPay.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxPay)
	var payResp struct {
		Message string `json:"message"`
		Data    struct {
			OrderID string `json:"order_id"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recPay.Body.Bytes(), &payResp))
	require.Equal(t, "success", payResp.Message)
	require.NotEmpty(t, payResp.Data.OrderID)
	assert.Equal(t, []string{"100.00"}, seenAmounts)

	var meta model.YundingTopUpOrder
	require.NoError(t, db.Where("trade_no = ?", payResp.Data.OrderID).First(&meta).Error)
	assert.Equal(t, operation_setting.QuotaDisplayTypeCNY, meta.DisplayCurrency)
	assert.Equal(t, int64(100), meta.DisplayAmount)
	assert.Equal(t, 7462687, meta.CreditedQuota)

	// 3. Callback settles exact 7,462,687 quota (¥100 / 6.7 * 500,000 rounded)
	notifyParams := map[string]string{
		"merchantOrderNo": payResp.Data.OrderID,
		"orderNo":         "YDCNY001",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "100",
	}
	notifyParams["sign"] = yunding.Sign(notifyParams, apiKey)
	notifyBytes, err := common.Marshal(notifyParams)
	require.NoError(t, err)

	recNotify := httptest.NewRecorder()
	ctxNotify, _ := gin.CreateTestContext(recNotify)
	ctxNotify.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(notifyBytes))
	ctxNotify.Request.Header.Set("Content-Type", "application/json")
	ctxNotify.Request.RemoteAddr = "8.217.165.200:54321"
	YundingNotify(ctxNotify)
	assert.Equal(t, "success", recNotify.Body.String())

	var reloadedUser model.User
	require.NoError(t, db.Where("id = ?", user.Id).First(&reloadedUser).Error)
	assert.Equal(t, 100+7462687, reloadedUser.Quota)

	require.NoError(t, db.Where("trade_no = ?", payResp.Data.OrderID).First(&meta).Error)
	assert.Equal(t, string(notifyBytes), meta.CallbackPayload)
	assert.Greater(t, meta.CallbackTime, int64(0))

	// 4. User billing history returns exact credited_quota for CNY display
	recList := httptest.NewRecorder()
	ctxList, _ := gin.CreateTestContext(recList)
	ctxList.Set("id", user.Id)
	ctxList.Request = httptest.NewRequest(http.MethodGet, "/api/user/topup?p=1&page_size=10", nil)
	GetUserTopUps(ctxList)
	var listResp struct {
		Success bool `json:"success"`
		Data    struct {
			Items []struct {
				TradeNo       string `json:"trade_no"`
				CreditedQuota int    `json:"credited_quota"`
			} `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recList.Body.Bytes(), &listResp))
	require.True(t, listResp.Success)
	require.Len(t, listResp.Data.Items, 1)
	assert.Equal(t, payResp.Data.OrderID, listResp.Data.Items[0].TradeNo)
	assert.Equal(t, 7462687, listResp.Data.Items[0].CreditedQuota)

	// 5. Admin manual completion of a second pending ¥200 CNY order also credits exact 14,925,373 quota
	recPay2 := httptest.NewRecorder()
	ctxPay2, _ := gin.CreateTestContext(recPay2)
	ctxPay2.Set("id", user.Id)
	ctxPay2.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(`{"amount":200,"pay_method_code":"8019"}`))
	ctxPay2.Request.Header.Set("Content-Type", "application/json")
	RequestYundingPay(ctxPay2)
	require.NoError(t, common.Unmarshal(recPay2.Body.Bytes(), &payResp))
	require.Equal(t, "success", payResp.Message)
	assert.Equal(t, []string{"100.00", "200.00"}, seenAmounts)

	recManual := httptest.NewRecorder()
	ctxManual, _ := gin.CreateTestContext(recManual)
	ctxManual.Request = httptest.NewRequest(http.MethodPost, "/api/topup/complete", strings.NewReader(`{"trade_no":"`+payResp.Data.OrderID+`"}`))
	ctxManual.Request.Header.Set("Content-Type", "application/json")
	ctxManual.Request.RemoteAddr = "127.0.0.1:12345"
	AdminCompleteTopUp(ctxManual)
	var manualResp map[string]any
	require.NoError(t, common.Unmarshal(recManual.Body.Bytes(), &manualResp))
	require.Equal(t, true, manualResp["success"])

	require.NoError(t, db.Where("id = ?", user.Id).First(&reloadedUser).Error)
	assert.Equal(t, 100+7462687+14925373, reloadedUser.Quota)
}

func TestYundingNotifyRawPayloadPersistenceAndTruncation(t *testing.T) {
	// 1. UTF-8 safe O(1) truncation preserves 3/4-byte runes and handles malformed bytes safely
	chinese := "支付回调数据测试"
	truncated := truncateYundingText(chinese, 7)
	assert.True(t, utf8.ValidString(truncated))
	assert.True(t, strings.HasSuffix(truncated, "...(truncated)"))
	assert.True(t, strings.HasPrefix(truncated, "支付"))
	assert.Equal(t, chinese, truncateYundingText(chinese, len(chinese)))

	emoji := "😀😀"
	truncatedEmoji := truncateYundingText(emoji, 7)
	assert.True(t, utf8.ValidString(truncatedEmoji))
	assert.Equal(t, "😀...(truncated)", truncatedEmoji)

	malformedLeading := "\xff" + strings.Repeat("a", 5000)
	truncatedMalformed := truncateYundingText(malformedLeading, 128)
	assert.Len(t, truncatedMalformed, 128+len("...(truncated)"))

	allCont := strings.Repeat("\x80", 5000)
	truncatedCont := truncateYundingText(allCont, 128)
	assert.Len(t, truncatedCont, 128+len("...(truncated)"))

	// 2. Stored payload handles body-only, query-only, and combined query+body
	assert.Equal(t, `{"a":"1"}`, buildYundingStoredCallbackPayload(http.MethodPost, "", "application/json", []byte(`{"a":"1"}`)))
	assert.Equal(t, "merchantOrderNo=YD1&orderType=3", buildYundingStoredCallbackPayload(http.MethodGet, "merchantOrderNo=YD1&orderType=3", "", nil))
	combined := buildYundingStoredCallbackPayload(http.MethodPost, "source=prod", "application/x-www-form-urlencoded", []byte("orderType=3"))
	var envelope map[string]string
	require.NoError(t, common.Unmarshal([]byte(combined), &envelope))
	assert.Equal(t, http.MethodPost, envelope["method"])
	assert.Equal(t, "source=prod", envelope["query"])
	assert.Equal(t, "orderType=3", envelope["body"])

	// 3. End-to-end callback payload persistence rules
	db, user := setupYundingControllerTestEnv(t)
	apiKey := setting.GetYundingConfig().ApiKey

	// 3a. Pending order with extension row: invalid signature must NOT write callback_payload
	timeoutOrder := &model.TopUp{
		UserId:          user.Id,
		Amount:          10,
		Money:           73,
		TradeNo:         "YD42NOTIMEOUT001",
		PaymentMethod:   model.PaymentMethodYunding,
		PaymentProvider: model.PaymentProviderYunding,
		CreateTime:      1796300001,
		Status:          common.TopUpStatusPending,
	}
	timeoutMeta := &model.YundingTopUpOrder{
		TradeNo:         timeoutOrder.TradeNo,
		UserID:          user.Id,
		DisplayCurrency: operation_setting.QuotaDisplayTypeUSD,
		DisplayAmount:   10,
		CreditedQuota:   5000000,
		CreateTime:      timeoutOrder.CreateTime,
	}
	require.NoError(t, model.InsertYundingTopUpAttempt(timeoutOrder, timeoutMeta))

	badSigBody := []byte(`{"merchantOrderNo":"YD42NOTIMEOUT001","orderNo":"YDREM_BAD","orderType":"4","origAmount":"73.00","sign":"invalid"}`)
	recBadSig := httptest.NewRecorder()
	ctxBadSig, _ := gin.CreateTestContext(recBadSig)
	ctxBadSig.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(badSigBody))
	ctxBadSig.Request.Header.Set("Content-Type", "application/json")
	ctxBadSig.Request.RemoteAddr = "8.217.165.200:54321"
	YundingNotify(ctxBadSig)
	assert.Equal(t, "fail", recBadSig.Body.String())

	var storedTimeout model.YundingTopUpOrder
	require.NoError(t, db.Where("trade_no = ?", timeoutOrder.TradeNo).First(&storedTimeout).Error)
	assert.Empty(t, storedTimeout.CallbackPayload)
	assert.Equal(t, int64(0), storedTimeout.CallbackTime)

	// 3b. Valid timeout callback via GET query persists raw query payload and marks expired
	timeoutParams := map[string]string{
		"merchantOrderNo": timeoutOrder.TradeNo,
		"orderNo":         "YDREM_TIMEOUT",
		"orderType":       yunding.OrderStatusTimeout,
		"origAmount":      "73.00",
	}
	timeoutParams["sign"] = yunding.Sign(timeoutParams, apiKey)
	q := url.Values{}
	for k, v := range timeoutParams {
		q.Set(k, v)
	}
	recTimeout := httptest.NewRecorder()
	ctxTimeout, _ := gin.CreateTestContext(recTimeout)
	ctxTimeout.Request = httptest.NewRequest(http.MethodGet, "/api/yunding/notify?"+q.Encode(), nil)
	ctxTimeout.Request.RemoteAddr = "8.217.165.200:54322"
	YundingNotify(ctxTimeout)
	assert.Equal(t, "success", recTimeout.Body.String())

	require.NoError(t, db.Where("trade_no = ?", timeoutOrder.TradeNo).First(&storedTimeout).Error)
	assert.Equal(t, q.Encode(), storedTimeout.CallbackPayload)
	assert.Greater(t, storedTimeout.CallbackTime, int64(0))
	reloadedTimeoutTopUp := model.GetTopUpByTradeNo(timeoutOrder.TradeNo)
	require.NotNil(t, reloadedTimeoutTopUp)
	assert.Equal(t, common.TopUpStatusExpired, reloadedTimeoutTopUp.Status)

	// 3c. Legacy top_ups order without pre-existing mowan_yunding_topups row still persists payload on success
	legacyOrder := &model.TopUp{
		UserId:          user.Id,
		Amount:          2,
		Money:           14.6,
		TradeNo:         "YD42NOLEGACY001",
		PaymentMethod:   model.PaymentMethodYunding,
		PaymentProvider: model.PaymentProviderYunding,
		CreateTime:      1796300002,
		Status:          common.TopUpStatusPending,
	}
	require.NoError(t, db.Create(legacyOrder).Error)

	legacyParams := map[string]string{
		"merchantOrderNo": legacyOrder.TradeNo,
		"orderNo":         "YDREM_LEGACY",
		"orderType":       yunding.OrderStatusSuccess,
		"origAmount":      "14.60",
	}
	legacyParams["sign"] = yunding.Sign(legacyParams, apiKey)
	legacyBytes, err := common.Marshal(legacyParams)
	require.NoError(t, err)

	recLegacy := httptest.NewRecorder()
	ctxLegacy, _ := gin.CreateTestContext(recLegacy)
	ctxLegacy.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", bytes.NewReader(legacyBytes))
	ctxLegacy.Request.Header.Set("Content-Type", "application/json")
	ctxLegacy.Request.RemoteAddr = "8.217.165.200:54323"
	YundingNotify(ctxLegacy)
	assert.Equal(t, "success", recLegacy.Body.String())

	var storedLegacy model.YundingTopUpOrder
	require.NoError(t, db.Where("trade_no = ?", legacyOrder.TradeNo).First(&storedLegacy).Error)
	assert.Equal(t, string(legacyBytes), storedLegacy.CallbackPayload)
	assert.Greater(t, storedLegacy.CallbackTime, int64(0))

	// Duplicate callback does not overwrite original stored payload
	dupForm := url.Values{}
	for k, v := range legacyParams {
		dupForm.Set(k, v)
	}
	recDup := httptest.NewRecorder()
	ctxDup, _ := gin.CreateTestContext(recDup)
	ctxDup.Request = httptest.NewRequest(http.MethodPost, "/api/yunding/notify", strings.NewReader(dupForm.Encode()))
	ctxDup.Request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	ctxDup.Request.RemoteAddr = "8.217.165.200:54324"
	YundingNotify(ctxDup)
	assert.Equal(t, "success", recDup.Body.String())

	require.NoError(t, db.Where("trade_no = ?", legacyOrder.TradeNo).First(&storedLegacy).Error)
	assert.Equal(t, string(legacyBytes), storedLegacy.CallbackPayload)
}

func TestYundingChannelMinMaxLimitsForTopUpSubscriptionAndConfig(t *testing.T) {
	db, user := setupYundingControllerTestEnv(t)

	var remoteCalls int
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		remoteCalls++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://cashier.example.com/pay/limits","orderNo":"YDLIMIT001"}}`))
	}))
	defer gw.Close()

	// 1. Admin save rejects max_topup < min_topup and sub-cent positive limits, accepts valid [min, max]
	for _, invalidPayMethods := range []string{
		`[{\"name\":\"Alipay\",\"code\":\"8019\",\"min_topup\":100,\"max_topup\":50}]`,
		`[{\"name\":\"Alipay\",\"code\":\"8019\",\"min_topup\":0.004}]`,
		`[{\"name\":\"Alipay\",\"code\":\"8019\",\"max_topup\":0.004}]`,
	} {
		recBadRange := httptest.NewRecorder()
		ctxBadRange, _ := gin.CreateTestContext(recBadRange)
		ctxBadRange.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{"pay_methods":"`+invalidPayMethods+`"}`))
		ctxBadRange.Request.Header.Set("Content-Type", "application/json")
		SaveYundingConfig(ctxBadRange)
		var saveResp map[string]any
		require.NoError(t, common.Unmarshal(recBadRange.Body.Bytes(), &saveResp))
		assert.Equal(t, false, saveResp["success"])
	}
	var saveResp map[string]any

	recValid := httptest.NewRecorder()
	ctxValid, _ := gin.CreateTestContext(recValid)
	ctxValid.Request = httptest.NewRequest(http.MethodPost, "/api/option/yunding/save", strings.NewReader(`{
		"enabled": true,
		"gateway_url": "`+gw.URL+`",
		"merchant_code": "MCH001",
		"api_key": "unit_test_yunding_secret_key",
		"unit_price": 6.7,
		"min_topup": 1,
		"pay_methods": "[{\"name\":\"Alipay\",\"code\":\"8019\",\"min_topup\":30,\"max_topup\":500}]"
	}`))
	ctxValid.Request.Header.Set("Content-Type", "application/json")
	SaveYundingConfig(ctxValid)
	require.NoError(t, common.Unmarshal(recValid.Body.Bytes(), &saveResp))
	require.Equal(t, true, saveResp["success"])
	savedMethods := setting.GetYundingPayMethods()
	require.Len(t, savedMethods, 1)
	assert.InDelta(t, 30, savedMethods[0].MinTopUp, 0.001)
	assert.InDelta(t, 500, savedMethods[0].MaxTopUp, 0.001)

	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeCNY
	operation_setting.USDExchangeRate = 6.7
	yundingHTTPClient = gw.Client()

	// 2. Wallet preview without channel code succeeds for ¥20 (outside channel min) and ¥600 (outside channel max)
	for _, body := range []string{`{"amount":20}`, `{"amount":600}`} {
		recPrev := httptest.NewRecorder()
		ctxPrev, _ := gin.CreateTestContext(recPrev)
		ctxPrev.Set("id", user.Id)
		ctxPrev.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/amount", strings.NewReader(body))
		ctxPrev.Request.Header.Set("Content-Type", "application/json")
		RequestYundingAmount(ctxPrev)
		var resp map[string]any
		require.NoError(t, common.Unmarshal(recPrev.Body.Bytes(), &resp))
		assert.Equal(t, "success", resp["message"])
	}

	// 3. Wallet payment with channel 8019 rejects ¥29 and ¥501, accepts ¥30 and ¥500
	for _, badBody := range []string{
		`{"amount":29,"pay_method_code":"8019"}`,
		`{"amount":501,"pay_method_code":"8019"}`,
	} {
		recBad := httptest.NewRecorder()
		ctxBad, _ := gin.CreateTestContext(recBad)
		ctxBad.Set("id", user.Id)
		ctxBad.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(badBody))
		ctxBad.Request.Header.Set("Content-Type", "application/json")
		RequestYundingPay(ctxBad)
		var resp map[string]any
		require.NoError(t, common.Unmarshal(recBad.Body.Bytes(), &resp))
		assert.Equal(t, "error", resp["message"])
	}
	assert.Equal(t, 0, remoteCalls)

	for _, okBody := range []string{
		`{"amount":30,"pay_method_code":"8019"}`,
		`{"amount":500,"pay_method_code":"8019"}`,
	} {
		recOK := httptest.NewRecorder()
		ctxOK, _ := gin.CreateTestContext(recOK)
		ctxOK.Set("id", user.Id)
		ctxOK.Request = httptest.NewRequest(http.MethodPost, "/api/user/yunding/pay", strings.NewReader(okBody))
		ctxOK.Request.Header.Set("Content-Type", "application/json")
		RequestYundingPay(ctxOK)
		var resp map[string]any
		require.NoError(t, common.Unmarshal(recOK.Body.Bytes(), &resp))
		assert.Equal(t, "success", resp["message"])
	}
	assert.Equal(t, 2, remoteCalls)

	// 4. Subscription plans enforce the same channel CNY limits (¥20 rejected, ¥600 rejected, ¥100 accepted)
	plans := []*model.SubscriptionPlan{
		{Id: 31, Title: "Too Small CNY", PriceAmount: 20, Currency: "CNY", DurationUnit: model.SubscriptionDurationMonth, DurationValue: 1, TotalAmount: 1000000, Enabled: true},
		{Id: 32, Title: "Too Large USD", PriceAmount: 100, Currency: "USD", DurationUnit: model.SubscriptionDurationMonth, DurationValue: 1, TotalAmount: 5000000, Enabled: true}, // 100 * 6.7 = ¥670 > ¥500
		{Id: 33, Title: "In Range USD", PriceAmount: 10, Currency: "USD", DurationUnit: model.SubscriptionDurationMonth, DurationValue: 1, TotalAmount: 2000000, Enabled: true},   // 10 * 6.7 = ¥67
	}
	for _, p := range plans {
		require.NoError(t, db.Create(p).Error)
	}

	for _, planID := range []string{"31", "32"} {
		recSubBad := httptest.NewRecorder()
		ctxSubBad, _ := gin.CreateTestContext(recSubBad)
		ctxSubBad.Set("id", user.Id)
		ctxSubBad.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/yunding/pay", strings.NewReader(`{"plan_id":`+planID+`,"pay_method_code":"8019"}`))
		ctxSubBad.Request.Header.Set("Content-Type", "application/json")
		SubscriptionRequestYundingPay(ctxSubBad)
		var resp map[string]any
		require.NoError(t, common.Unmarshal(recSubBad.Body.Bytes(), &resp))
		assert.Equal(t, false, resp["success"])
	}
	assert.Equal(t, 2, remoteCalls)

	recSubOK := httptest.NewRecorder()
	ctxSubOK, _ := gin.CreateTestContext(recSubOK)
	ctxSubOK.Set("id", user.Id)
	ctxSubOK.Request = httptest.NewRequest(http.MethodPost, "/api/subscription/yunding/pay", strings.NewReader(`{"plan_id":33,"pay_method_code":"8019"}`))
	ctxSubOK.Request.Header.Set("Content-Type", "application/json")
	SubscriptionRequestYundingPay(ctxSubOK)
	var subOKResp map[string]any
	require.NoError(t, common.Unmarshal(recSubOK.Body.Bytes(), &subOKResp))
	assert.Equal(t, "success", subOKResp["message"])
	assert.Equal(t, 3, remoteCalls)
}
