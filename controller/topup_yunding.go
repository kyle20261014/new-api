package controller

import (
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/internal/mowan/yunding"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const (
	yundingTopUpTradePrefix        = "YD"
	yundingSubscriptionTradePrefix = "SUBYD"
	maxYundingNotifyBodyBytes      = 1 << 20  // 1 MiB
	maxYundingLogBodyBytes         = 4 << 10  // 4 KiB per log entry
	maxYundingLogQueryBytes        = 2 << 10  // 2 KiB per log entry
	maxYundingStoredPayloadBytes   = 64 << 10 // 64 KiB persisted in DB
)

// yundingHTTPClient is nil in production (uses default timeout client) and can be swapped in unit tests.
var yundingHTTPClient *http.Client

type YundingPayRequest struct {
	Amount         int64  `json:"amount"`
	PayMethodIndex *int   `json:"pay_method_index"`
	PayMethodCode  string `json:"pay_method_code"`
}

// SaveYundingConfigRequest supports both full-form saves and partial field updates so concurrent
// admins editing different fields merge cleanly against persisted DB rows inside a transaction.
type SaveYundingConfigRequest struct {
	Enabled      *bool    `json:"enabled,omitempty"`
	GatewayUrl   *string  `json:"gateway_url,omitempty"`
	MerchantCode *string  `json:"merchant_code,omitempty"`
	ApiKey       *string  `json:"api_key,omitempty"`
	NotifyUrl    *string  `json:"notify_url,omitempty"`
	CallbackIPs  *string  `json:"callback_ips,omitempty"`
	UnitPrice    *float64 `json:"unit_price,omitempty"`
	MinTopUp     *int     `json:"min_topup,omitempty"`
	PayMethods   *string  `json:"pay_methods,omitempty"`
}

// SaveYundingConfig atomically validates and persists YundingPay settings in a single DB transaction.
// Blank or omitted api_key preserves the existing stored key.
func SaveYundingConfig(c *gin.Context) {
	var req SaveYundingConfigRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if req.UnitPrice != nil && (math.IsNaN(*req.UnitPrice) || math.IsInf(*req.UnitPrice, 0) || *req.UnitPrice < 0) {
		common.ApiErrorT(c, "YundingPay unit price must be a non-negative number")
		return
	}
	if req.Enabled != nil && *req.Enabled && !operation_setting.IsPaymentComplianceConfirmed() {
		common.ApiErrorT(c, "Payment, redemption, subscription, and invitation reward features are disabled. The administrator must confirm compliance terms before enabling them.")
		return
	}

	values := make(map[string]string)
	if req.Enabled != nil {
		values["YundingEnabled"] = strconv.FormatBool(*req.Enabled)
	}
	if req.GatewayUrl != nil {
		values["YundingGatewayUrl"] = strings.TrimSpace(*req.GatewayUrl)
	}
	if req.MerchantCode != nil {
		values["YundingMerchantCode"] = strings.TrimSpace(*req.MerchantCode)
	}
	if req.NotifyUrl != nil {
		values["YundingNotifyUrl"] = strings.TrimSpace(*req.NotifyUrl)
	}
	if req.CallbackIPs != nil {
		values["YundingCallbackIPs"] = strings.TrimSpace(*req.CallbackIPs)
	}
	if req.UnitPrice != nil {
		values["YundingUnitPrice"] = strconv.FormatFloat(*req.UnitPrice, 'f', -1, 64)
	}
	if req.MinTopUp != nil {
		values["YundingMinTopUp"] = strconv.Itoa(*req.MinTopUp)
	}
	if req.PayMethods != nil {
		values["YundingPayMethods"] = strings.TrimSpace(*req.PayMethods)
	}
	apiKeyUpdated := false
	if req.ApiKey != nil {
		if apiKey := strings.TrimSpace(*req.ApiKey); apiKey != "" {
			values["YundingApiKey"] = apiKey
			apiKeyUpdated = true
		}
	}

	if len(values) > 0 {
		if err := model.UpdateOptionsBulk(values); err != nil {
			common.ApiError(c, err)
			return
		}
		recordManageAudit(c, "option.yunding.save", map[string]any{
			"fields_updated": len(values),
			"key_updated":    apiKeyUpdated,
		})
	}

	cfg := setting.GetYundingConfig()
	common.ApiSuccess(c, gin.H{
		"enabled":        cfg.Enabled,
		"key_configured": cfg.ApiKey != "",
	})
}

func getYundingClient(cfg setting.YundingConfig) (*yunding.Client, error) {
	return yunding.NewClient(yunding.Config{
		GatewayURL:   cfg.GatewayUrl,
		MerchantCode: cfg.MerchantCode,
		APIKey:       cfg.ApiKey,
	}, yundingHTTPClient)
}

func getYundingUnitPrice(cfg setting.YundingConfig) float64 {
	if cfg.UnitPrice > 0 {
		return cfg.UnitPrice
	}
	if operation_setting.Price > 0 {
		return operation_setting.Price
	}
	return 1
}

func getYundingNotifyURL(cfg setting.YundingConfig) (string, error) {
	raw := strings.TrimSpace(cfg.NotifyUrl)
	if raw == "" {
		callbackAddr := strings.TrimRight(strings.TrimSpace(service.GetCallbackAddress()), "/")
		if callbackAddr == "" {
			return "", errors.New("callback URL is not configured")
		}
		raw = callbackAddr + "/api/yunding/notify"
	}
	return yunding.ValidateNotifyURL(raw)
}

// resolveYundingPayMethod prefers the stable channel code when provided so admin reordering
// or deletion cannot silently route an older page to a different channel; falls back to index.
func resolveYundingPayMethod(cfg setting.YundingConfig, code string, index *int) (constant.YundingPayMethod, error) {
	methods := cfg.PayMethods
	if len(methods) == 0 {
		return constant.YundingPayMethod{}, common.NewMessage("Payment method does not exist")
	}
	if trimmedCode := strings.TrimSpace(code); trimmedCode != "" {
		for _, method := range methods {
			if strings.TrimSpace(method.Code) == trimmedCode {
				return method, nil
			}
		}
		return constant.YundingPayMethod{}, common.NewMessage("Unsupported payment method")
	}
	idx := 0
	if index != nil {
		idx = *index
	}
	if idx < 0 || idx >= len(methods) {
		return constant.YundingPayMethod{}, common.NewMessage("Unsupported payment method")
	}
	method := methods[idx]
	if strings.TrimSpace(method.Code) == "" {
		return constant.YundingPayMethod{}, common.NewMessage("Unsupported payment method")
	}
	return method, nil
}

func formatYundingLimitAmount(d decimal.Decimal) string {
	rounded := d.Round(2)
	if rounded.Equal(rounded.Truncate(0)) {
		return rounded.Truncate(0).String()
	}
	return rounded.StringFixed(2)
}

// validateYundingChannelAmountLimits checks the actual payable CNY amount against
// the channel's configured minimum and maximum single-order limits.
func validateYundingChannelAmountLimits(payMoney decimal.Decimal, method *constant.YundingPayMethod) error {
	if method == nil {
		return nil
	}
	if method.MinTopUp > 0 {
		minMoney := decimal.NewFromFloat(method.MinTopUp).Round(2)
		if payMoney.LessThan(minMoney) {
			return common.NewMessage("Payment amount for this channel cannot be less than ¥{{min}}", map[string]any{
				"min": formatYundingLimitAmount(minMoney),
			})
		}
	}
	if method.MaxTopUp > 0 {
		maxMoney := decimal.NewFromFloat(method.MaxTopUp).Round(2)
		if payMoney.GreaterThan(maxMoney) {
			return common.NewMessage("Payment amount for this channel cannot exceed ¥{{max}}", map[string]any{
				"max": formatYundingLimitAmount(maxMoney),
			})
		}
	}
	return nil
}

// yundingTopUpQuote captures a consistent billing calculation computed from a single snapshot
// of QuotaDisplayType, QuotaPerUnit, and YundingConfig.
type yundingTopUpQuote struct {
	minTopUp         int64
	normalizedAmount int64
	creditedQuota    int
	payMoney         decimal.Decimal
}

func quoteYundingTopUp(
	cfg setting.YundingConfig,
	displayType string,
	quotaPerUnit float64,
	usdExchangeRate float64,
	amount int64,
	method *constant.YundingPayMethod,
	group string,
) (yundingTopUpQuote, error) {
	dQuotaPerUnit := decimal.NewFromFloat(quotaPerUnit)
	if math.IsNaN(quotaPerUnit) || math.IsInf(quotaPerUnit, 0) || !dQuotaPerUnit.IsPositive() {
		return yundingTopUpQuote{}, common.NewMessage("Payment configuration error")
	}

	minUnits := cfg.MinTopUp
	if minUnits < 1 {
		minUnits = 1
	}

	minTopUp := int64(minUnits)
	if displayType == operation_setting.QuotaDisplayTypeTokens {
		quota, err := common.WalletQuotaFromDecimalStrict(
			decimal.NewFromInt(int64(minUnits)).Mul(dQuotaPerUnit),
		)
		if err != nil {
			minTopUp = common.MaxWalletQuota
		} else {
			minTopUp = int64(quota)
		}
	}

	if amount <= 0 {
		return yundingTopUpQuote{}, common.NewMessage("Top-up amount must be positive")
	}
	if amount < minTopUp {
		return yundingTopUpQuote{}, common.NewMessage("Top-up amount cannot be less than {{min}}", map[string]any{"min": minTopUp})
	}

	topupGroupRatio := common.GetTopupGroupRatio(group)
	if topupGroupRatio == 0 {
		topupGroupRatio = 1
	}

	discount := 1.0
	if ds, ok := operation_setting.GetPaymentSetting().AmountDiscount[int(amount)]; ok && ds > 0 {
		discount = ds
	}

	if displayType == operation_setting.QuotaDisplayTypeCNY {
		if math.IsNaN(usdExchangeRate) || math.IsInf(usdExchangeRate, 0) || usdExchangeRate <= 0 {
			return yundingTopUpQuote{}, common.NewMessage("Payment configuration error")
		}
		dExchangeRate := decimal.NewFromFloat(usdExchangeRate)
		dAmountCNY := decimal.NewFromInt(amount)

		creditedQuota, err := common.WalletQuotaFromDecimalStrict(
			dAmountCNY.Mul(dQuotaPerUnit).Div(dExchangeRate).Round(0),
		)
		if err != nil || creditedQuota <= 0 {
			return yundingTopUpQuote{}, model.ErrInvalidTopUpQuota
		}

		normalizedAmount := dAmountCNY.Div(dExchangeRate).Round(0).IntPart()
		if normalizedAmount < 1 {
			normalizedAmount = 1
		}

		payMoney := dAmountCNY.
			Mul(decimal.NewFromFloat(getYundingUnitPrice(cfg))).
			Div(dExchangeRate).
			Mul(decimal.NewFromFloat(topupGroupRatio)).
			Mul(decimal.NewFromFloat(discount)).
			Round(2)
		if payMoney.LessThan(decimal.NewFromFloat(0.01)) {
			return yundingTopUpQuote{}, common.NewMessage("Payment amount is too low")
		}
		if err := validateYundingChannelAmountLimits(payMoney, method); err != nil {
			return yundingTopUpQuote{}, err
		}

		return yundingTopUpQuote{
			minTopUp:         minTopUp,
			normalizedAmount: normalizedAmount,
			creditedQuota:    creditedQuota,
			payMoney:         payMoney,
		}, nil
	}

	normalizedAmount := amount
	if displayType == operation_setting.QuotaDisplayTypeTokens {
		dAmount := decimal.NewFromInt(amount)
		if !dAmount.Mod(dQuotaPerUnit).IsZero() {
			return yundingTopUpQuote{}, common.NewMessage("Top-up amount must be an integer multiple of {{unit}}", map[string]any{
				"unit": dQuotaPerUnit.String(),
			})
		}
		normalizedAmount = dAmount.Div(dQuotaPerUnit).IntPart()
		if normalizedAmount < 1 {
			return yundingTopUpQuote{}, common.NewMessage("Payment amount is too low")
		}
	}

	creditedQuota, err := common.WalletQuotaFromDecimalStrict(
		decimal.NewFromInt(normalizedAmount).Mul(dQuotaPerUnit),
	)
	if err != nil || creditedQuota <= 0 {
		return yundingTopUpQuote{}, model.ErrInvalidTopUpQuota
	}

	payMoney := decimal.NewFromInt(normalizedAmount).
		Mul(decimal.NewFromFloat(getYundingUnitPrice(cfg))).
		Mul(decimal.NewFromFloat(topupGroupRatio)).
		Mul(decimal.NewFromFloat(discount)).
		Round(2)
	if payMoney.LessThan(decimal.NewFromFloat(0.01)) {
		return yundingTopUpQuote{}, common.NewMessage("Payment amount is too low")
	}
	if err := validateYundingChannelAmountLimits(payMoney, method); err != nil {
		return yundingTopUpQuote{}, err
	}

	return yundingTopUpQuote{
		minTopUp:         minTopUp,
		normalizedAmount: normalizedAmount,
		creditedQuota:    creditedQuota,
		payMoney:         payMoney,
	}, nil
}

func RequestYundingAmount(c *gin.Context) {
	cfg := setting.GetYundingConfig()
	if !isPaymentComplianceConfirmed() || !cfg.Enabled || !cfg.TopUpConfigured() {
		paymentError(c, common.NewMessage("YundingPay payment is not enabled"))
		return
	}

	var req YundingPayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}

	var selectedMethod *constant.YundingPayMethod
	if strings.TrimSpace(req.PayMethodCode) != "" || req.PayMethodIndex != nil {
		method, err := resolveYundingPayMethod(cfg, req.PayMethodCode, req.PayMethodIndex)
		if err != nil {
			paymentError(c, err)
			return
		}
		selectedMethod = &method
	}

	id := c.GetInt("id")
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}

	// Capture displayType, QuotaPerUnit, and USDExchangeRate once so validation, capacity check,
	// and pricing are always derived from the exact same billing unit snapshot.
	displayType := operation_setting.GetQuotaDisplayType()
	quotaPerUnit := common.QuotaPerUnit
	usdExchangeRate := operation_setting.USDExchangeRate
	quote, err := quoteYundingTopUp(cfg, displayType, quotaPerUnit, usdExchangeRate, req.Amount, selectedMethod, group)
	if err != nil {
		paymentError(c, err)
		return
	}
	if err := model.ValidateTopUpQuotaCapacity(id, quote.creditedQuota); err != nil {
		paymentError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "success", "data": quote.payMoney.StringFixed(2)})
}

func RequestYundingPay(c *gin.Context) {
	cfg := setting.GetYundingConfig()
	if !isPaymentComplianceConfirmed() || !cfg.Enabled || !cfg.TopUpConfigured() {
		paymentError(c, common.NewMessage("YundingPay payment is not enabled"))
		return
	}

	var req YundingPayRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}

	method, err := resolveYundingPayMethod(cfg, req.PayMethodCode, req.PayMethodIndex)
	if err != nil {
		paymentError(c, err)
		return
	}

	id := c.GetInt("id")
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}

	// Snapshot global display mode, unit, and exchange rate once so stored quota, capacity check,
	// and gateway Money are mathematically guaranteed to share one billing snapshot.
	displayType := operation_setting.GetQuotaDisplayType()
	quotaPerUnit := common.QuotaPerUnit
	usdExchangeRate := operation_setting.USDExchangeRate
	quote, err := quoteYundingTopUp(cfg, displayType, quotaPerUnit, usdExchangeRate, req.Amount, &method, group)
	if err != nil {
		paymentError(c, err)
		return
	}
	if err := model.ValidateTopUpQuotaCapacity(id, quote.creditedQuota); err != nil {
		paymentError(c, err)
		return
	}

	client, err := getYundingClient(cfg)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay client initialization failed user_id=%d error=%q", id, err.Error()))
		paymentError(c, common.NewMessage("Payment configuration error"))
		return
	}

	notifyURL, err := getYundingNotifyURL(cfg)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay callback URL invalid user_id=%d error=%q", id, err.Error()))
		paymentError(c, common.NewMessage("Callback URL configuration error"))
		return
	}

	now := time.Now().Unix()
	tradeNo := fmt.Sprintf("%s%dNO%s%d", yundingTopUpTradePrefix, id, common.GetRandomString(6), now)
	topUp := &model.TopUp{
		UserId:          id,
		Amount:          quote.normalizedAmount,
		Money:           quote.payMoney.InexactFloat64(),
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodYunding,
		PaymentProvider: model.PaymentProviderYunding,
		CreateTime:      now,
		Status:          common.TopUpStatusPending,
	}
	meta := &model.YundingTopUpOrder{
		TradeNo:         tradeNo,
		UserID:          id,
		DisplayCurrency: displayType,
		DisplayAmount:   req.Amount,
		CreditedQuota:   quote.creditedQuota,
		CreateTime:      now,
	}
	if err := model.InsertYundingTopUpAttempt(topUp, meta); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to create top-up order user_id=%d trade_no=%s amount=%d error=%q", id, tradeNo, req.Amount, err.Error()))
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}

	result, err := client.CreateOrder(c.Request.Context(), yunding.CreateOrderArgs{
		Amount:          quote.payMoney.StringFixed(2),
		ChannelCode:     method.Code,
		MerchantOrderNo: tradeNo,
		NotifyURL:       notifyURL,
	})
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to create remote order user_id=%d trade_no=%s channel_code=%s amount=%s error=%q", id, tradeNo, method.Code, quote.payMoney.StringFixed(2), err.Error()))
		// Only close the local order on an explicit business-level rejection from the gateway.
		// Uncertain transport/timeout/decode errors keep the order pending so a later valid callback can settle it.
		var apiErr *yunding.APIError
		if errors.As(err, &apiErr) {
			if statusErr := model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderYunding, common.TopUpStatusFailed); statusErr != nil {
				logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to mark order as failed trade_no=%s error=%q", tradeNo, statusErr.Error()))
			}
		}
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}

	logger.LogInfo(c.Request.Context(), common.LogText("YundingPay top-up order created user_id=%d trade_no=%s remote_order_no=%s channel_code=%s channel_name=%q amount=%d money=%s", id, tradeNo, result.OrderNo, method.Code, method.Name, req.Amount, quote.payMoney.StringFixed(2)))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"payment_url": result.PaymentURL,
			"order_id":    tradeNo,
		},
	})
}

func truncateYundingText(s string, maxBytes int) string {
	if maxBytes <= 0 || len(s) <= maxBytes {
		return s
	}
	cut := maxBytes
	// Back up at most utf8.UTFMax-1 bytes to avoid splitting a valid multi-byte UTF-8 rune,
	// while remaining strictly O(1) even if earlier bytes in s are invalid UTF-8.
	for steps := 0; cut > 0 && steps < utf8.UTFMax-1 && !utf8.RuneStart(s[cut]); steps++ {
		cut--
	}
	if cut > 0 && !utf8.RuneStart(s[cut]) {
		cut = maxBytes
	}
	return s[:cut] + "...(truncated)"
}

func readYundingRequestBody(body io.ReadCloser, maxBytes int64) ([]byte, error) {
	if body == nil {
		return nil, nil
	}
	return io.ReadAll(io.LimitReader(body, maxBytes+1))
}

func buildYundingStoredCallbackPayload(method, rawQuery, contentType string, bodyBytes []byte) string {
	bodyStr := string(bodyBytes)
	switch {
	case len(bodyBytes) > 0 && rawQuery == "":
		return truncateYundingText(bodyStr, maxYundingStoredPayloadBytes)
	case len(bodyBytes) == 0 && rawQuery != "":
		return truncateYundingText(rawQuery, maxYundingStoredPayloadBytes)
	case len(bodyBytes) == 0 && rawQuery == "":
		return ""
	default:
		envelope, err := common.Marshal(map[string]string{
			"method":       method,
			"content_type": contentType,
			"query":        rawQuery,
			"body":         bodyStr,
		})
		if err != nil {
			return truncateYundingText(bodyStr, maxYundingStoredPayloadBytes)
		}
		return truncateYundingText(string(envelope), maxYundingStoredPayloadBytes)
	}
}

func YundingNotify(c *gin.Context) {
	cfg := setting.GetYundingConfig()
	method := c.Request.Method
	path := c.Request.URL.Path
	rawQuery := c.Request.URL.RawQuery
	contentType := c.ContentType()
	clientIP := c.ClientIP()
	remoteAddr := c.Request.RemoteAddr
	xff := c.GetHeader("X-Forwarded-For")
	logQuery := truncateYundingText(rawQuery, maxYundingLogQueryBytes)
	logContentType := truncateYundingText(contentType, 128)
	logXFF := truncateYundingText(xff, 256)

	if !isPaymentComplianceConfirmed() || !cfg.Enabled || !cfg.WebhookConfigured() {
		logger.LogWarn(c.Request.Context(), common.LogText(
			"YundingPay webhook rejected reason=webhook_disabled method=%s path=%q raw_query=%q client_ip=%s remote_addr=%s xff=%q",
			method, path, logQuery, clientIP, remoteAddr, logXFF,
		))
		c.String(http.StatusOK, "fail")
		return
	}

	if !yunding.IsAllowedCallbackIP(clientIP, cfg.CallbackIPs) {
		// Read only a small preview (<=4 KiB) from disallowed IPs so real gateway IP changes
		// remain fully debuggable without allowing unauthenticated 1 MiB body floods.
		previewBytes, _ := readYundingRequestBody(c.Request.Body, maxYundingLogBodyBytes)
		logger.LogWarn(c.Request.Context(), common.LogText(
			"YundingPay webhook rejected reason=ip_not_allowed method=%s path=%q raw_query=%q content_type=%q client_ip=%s remote_addr=%s xff=%q body_len=%d raw_body=%q",
			method, path, logQuery, logContentType, clientIP, remoteAddr, logXFF, len(previewBytes), truncateYundingText(string(previewBytes), maxYundingLogBodyBytes),
		))
		c.String(http.StatusOK, "fail")
		return
	}

	bodyBytes, err := readYundingRequestBody(c.Request.Body, maxYundingNotifyBodyBytes)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText(
			"YundingPay webhook failed to read body method=%s path=%q raw_query=%q content_type=%q client_ip=%s remote_addr=%s xff=%q error=%q",
			method, path, logQuery, logContentType, clientIP, remoteAddr, logXFF, err.Error(),
		))
		c.String(http.StatusOK, "fail")
		return
	}
	if len(bodyBytes) > maxYundingNotifyBodyBytes {
		logger.LogWarn(c.Request.Context(), common.LogText(
			"YundingPay webhook rejected oversized body method=%s path=%q raw_query=%q content_type=%q client_ip=%s remote_addr=%s xff=%q body_len=%d raw_body=%q",
			method, path, logQuery, logContentType, clientIP, remoteAddr, logXFF, len(bodyBytes), truncateYundingText(string(bodyBytes), maxYundingLogBodyBytes),
		))
		c.String(http.StatusOK, "fail")
		return
	}

	logger.LogInfo(c.Request.Context(), common.LogText(
		"YundingPay webhook raw request method=%s path=%q raw_query=%q content_type=%q client_ip=%s remote_addr=%s xff=%q body_len=%d raw_body=%q",
		method, path, logQuery, logContentType, clientIP, remoteAddr, logXFF, len(bodyBytes), truncateYundingText(string(bodyBytes), maxYundingLogBodyBytes),
	))

	payload, err := yunding.ParseNotifyPayload(method, bodyBytes, contentType, c.Request.URL.Query())
	if err != nil {
		logger.LogWarn(c.Request.Context(), common.LogText("YundingPay webhook failed to parse payload path=%q client_ip=%s error=%q", path, clientIP, err.Error()))
		c.String(http.StatusOK, "fail")
		return
	}
	logger.LogInfo(c.Request.Context(), common.LogText("YundingPay webhook received trade_no=%s order_no=%s order_type=%s orig_amount=%s client_ip=%s", payload.MerchantOrderNo, payload.OrderNo, payload.OrderType, payload.OrigAmount, clientIP))

	if !yunding.VerifyNotify(payload, cfg.ApiKey) {
		logger.LogWarn(c.Request.Context(), common.LogText("YundingPay webhook signature verification failed trade_no=%s order_no=%s client_ip=%s", payload.MerchantOrderNo, payload.OrderNo, clientIP))
		c.String(http.StatusOK, "fail")
		return
	}

	rawPayload := buildYundingStoredCallbackPayload(method, rawQuery, contentType, bodyBytes)
	if strings.HasPrefix(payload.MerchantOrderNo, yundingSubscriptionTradePrefix) {
		handleYundingSubscriptionNotify(c, payload, rawPayload, clientIP)
		return
	}
	handleYundingTopUpNotify(c, payload, rawPayload, clientIP)
}

func handleYundingTopUpNotify(c *gin.Context, payload *yunding.NotifyPayload, rawPayload string, clientIP string) {
	tradeNo := payload.MerchantOrderNo

	switch payload.OrderType {
	case yunding.OrderStatusSuccess:
		LockOrder(tradeNo)
		defer UnlockOrder(tradeNo)

		alreadyDone, err := model.RechargeYundingWithPayload(tradeNo, payload.OrigAmount, clientIP, rawPayload)
		if err != nil {
			switch {
			case errors.Is(err, model.ErrTopUpNotFound):
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay callback order not found trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
			case errors.Is(err, model.ErrPaymentMethodMismatch):
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay callback payment provider mismatch trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
			case errors.Is(err, model.ErrTopUpStatusInvalid):
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay callback order status invalid trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
			case errors.Is(err, model.ErrTopUpAmountMismatch):
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay callback amount mismatch trade_no=%s order_no=%s orig_amount=%s client_ip=%s", tradeNo, payload.OrderNo, payload.OrigAmount, clientIP))
			default:
				logger.LogError(c.Request.Context(), common.LogText("YundingPay top-up processing failed trade_no=%s order_no=%s client_ip=%s error=%q", tradeNo, payload.OrderNo, clientIP, err.Error()))
			}
			c.String(http.StatusOK, "fail")
			return
		}
		if alreadyDone {
			logger.LogInfo(c.Request.Context(), common.LogText("YundingPay duplicate callback ignored trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
		} else {
			logger.LogInfo(c.Request.Context(), common.LogText("YundingPay top-up succeeded trade_no=%s order_no=%s orig_amount=%s client_ip=%s", tradeNo, payload.OrderNo, payload.OrigAmount, clientIP))
		}
		c.String(http.StatusOK, "success")

	case yunding.OrderStatusError, yunding.OrderStatusCancelled:
		err := model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderYunding, common.TopUpStatusFailed)
		if err != nil &&
			!errors.Is(err, model.ErrTopUpNotFound) &&
			!errors.Is(err, model.ErrTopUpStatusInvalid) {
			logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to mark order as failed trade_no=%s order_type=%s error=%q", tradeNo, payload.OrderType, err.Error()))
			c.String(http.StatusOK, "fail")
			return
		}
		if err == nil {
			if saveErr := model.SaveYundingTopUpCallbackPayload(tradeNo, rawPayload); saveErr != nil {
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay failed to persist callback payload trade_no=%s error=%q", tradeNo, saveErr.Error()))
			}
		}
		c.String(http.StatusOK, "success")

	case yunding.OrderStatusTimeout:
		err := model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderYunding, common.TopUpStatusExpired)
		if err != nil &&
			!errors.Is(err, model.ErrTopUpNotFound) &&
			!errors.Is(err, model.ErrTopUpStatusInvalid) {
			logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to mark order as expired trade_no=%s order_type=%s error=%q", tradeNo, payload.OrderType, err.Error()))
			c.String(http.StatusOK, "fail")
			return
		}
		if err == nil {
			if saveErr := model.SaveYundingTopUpCallbackPayload(tradeNo, rawPayload); saveErr != nil {
				logger.LogWarn(c.Request.Context(), common.LogText("YundingPay failed to persist callback payload trade_no=%s error=%q", tradeNo, saveErr.Error()))
			}
		}
		c.String(http.StatusOK, "success")

	default:
		logger.LogInfo(c.Request.Context(), common.LogText("YundingPay webhook ignored non-terminal event trade_no=%s order_type=%s client_ip=%s", tradeNo, payload.OrderType, clientIP))
		c.String(http.StatusOK, "success")
	}
}

func handleYundingSubscriptionNotify(c *gin.Context, payload *yunding.NotifyPayload, rawBody string, clientIP string) {
	tradeNo := payload.MerchantOrderNo

	switch payload.OrderType {
	case yunding.OrderStatusSuccess:
		LockOrder(tradeNo)
		defer UnlockOrder(tradeNo)

		order := model.GetSubscriptionOrderByTradeNo(tradeNo)
		if order == nil {
			logger.LogWarn(c.Request.Context(), common.LogText("YundingPay subscription callback order not found trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
			c.String(http.StatusOK, "fail")
			return
		}
		if order.PaymentProvider != model.PaymentProviderYunding {
			logger.LogWarn(c.Request.Context(), common.LogText("YundingPay subscription callback provider mismatch trade_no=%s order_no=%s client_ip=%s", tradeNo, payload.OrderNo, clientIP))
			c.String(http.StatusOK, "fail")
			return
		}
		if !yunding.AmountsMatch(order.Money, payload.OrigAmount) {
			logger.LogWarn(c.Request.Context(), common.LogText("YundingPay subscription callback amount mismatch trade_no=%s order_no=%s expected=%.2f actual=%s client_ip=%s", tradeNo, payload.OrderNo, order.Money, payload.OrigAmount, clientIP))
			c.String(http.StatusOK, "fail")
			return
		}

		if err := model.CompleteSubscriptionOrder(tradeNo, rawBody, model.PaymentProviderYunding, model.PaymentMethodYunding); err != nil {
			logger.LogError(c.Request.Context(), common.LogText("YundingPay subscription completion failed trade_no=%s order_no=%s client_ip=%s error=%q", tradeNo, payload.OrderNo, clientIP, err.Error()))
			c.String(http.StatusOK, "fail")
			return
		}
		logger.LogInfo(c.Request.Context(), common.LogText("YundingPay subscription completed trade_no=%s order_no=%s orig_amount=%s client_ip=%s", tradeNo, payload.OrderNo, payload.OrigAmount, clientIP))
		c.String(http.StatusOK, "success")

	case yunding.OrderStatusError, yunding.OrderStatusCancelled, yunding.OrderStatusTimeout:
		if err := model.ExpireSubscriptionOrder(tradeNo, model.PaymentProviderYunding); err != nil &&
			!errors.Is(err, model.ErrSubscriptionOrderNotFound) {
			logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to expire subscription order trade_no=%s order_type=%s error=%q", tradeNo, payload.OrderType, err.Error()))
			c.String(http.StatusOK, "fail")
			return
		}
		c.String(http.StatusOK, "success")

	default:
		logger.LogInfo(c.Request.Context(), common.LogText("YundingPay subscription webhook ignored non-terminal event trade_no=%s order_type=%s client_ip=%s", tradeNo, payload.OrderType, clientIP))
		c.String(http.StatusOK, "success")
	}
}
