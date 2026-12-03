package yunding

import (
	"context"
	"crypto/md5"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSignAndVerify_SyntheticVectors(t *testing.T) {
	const testKey = "unit_test_secret_key_for_yunding_sign"

	tests := []struct {
		name      string
		params    map[string]string
		wantPlain string
	}{
		{
			name: "create order decimal amount",
			params: map[string]string{
				"amount":          "10.50",
				"code":            "8019",
				"merchantCode":    "MCH001",
				"merchantOrderNo": "ORDER20261203001",
				"notifyUrl":       "https://example.com/api/yunding/notify",
			},
			wantPlain: "amount=10.50&code=8019&merchantCode=MCH001&merchantOrderNo=ORDER20261203001&notifyUrl=https://example.com/api/yunding/notify&secret=" + testKey,
		},
		{
			name: "create order integer amount",
			params: map[string]string{
				"amount":          "10",
				"code":            "8019",
				"merchantCode":    "MCH001",
				"merchantOrderNo": "ORDER20261203001",
				"notifyUrl":       "https://example.com/api/yunding/notify",
			},
			wantPlain: "amount=10&code=8019&merchantCode=MCH001&merchantOrderNo=ORDER20261203001&notifyUrl=https://example.com/api/yunding/notify&secret=" + testKey,
		},
		{
			name: "query order skips empty orderNo and sign",
			params: map[string]string{
				"merchantCode":    "MCH001",
				"merchantOrderNo": "ORDER20261203001",
				"orderNo":         "",
				"sign":            "ignored",
			},
			wantPlain: "merchantCode=MCH001&merchantOrderNo=ORDER20261203001&secret=" + testKey,
		},
		{
			name: "query order includes non-empty orderNo",
			params: map[string]string{
				"merchantCode":    "MCH001",
				"merchantOrderNo": "ORDER20261203001",
				"orderNo":         "ORD999",
			},
			wantPlain: "merchantCode=MCH001&merchantOrderNo=ORDER20261203001&orderNo=ORD999&secret=" + testKey,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := Sign(tc.params, testKey)
			wantSum := md5.Sum([]byte(tc.wantPlain))
			want := hex.EncodeToString(wantSum[:])
			assert.Equal(t, want, got)
			assert.Len(t, got, 32)
			assert.Equal(t, got, strings.ToLower(got))
			assert.True(t, Verify(tc.params, got, testKey))
			assert.False(t, Verify(tc.params, "00000000000000000000000000000000", testKey))
		})
	}
}

func TestURLAndCallbackIPValidation(t *testing.T) {
	got, err := NormalizeGatewayURL("https://pay.example.com/")
	require.NoError(t, err)
	assert.Equal(t, "https://pay.example.com", got)

	gotLocal, err := NormalizeGatewayURL("http://127.0.0.1:8080/")
	require.NoError(t, err)
	assert.Equal(t, "http://127.0.0.1:8080", gotLocal)

	_, err = NormalizeGatewayURL("http://pay.example.com")
	require.Error(t, err)
	_, err = NormalizeGatewayURL("https://user:pass@pay.example.com")
	require.Error(t, err)
	_, err = NormalizeGatewayURL("https://pay.example.com?foo=bar")
	require.Error(t, err)
	_, err = NormalizeGatewayURL("https://pay.example.com#frag")
	require.Error(t, err)
	_, err = NormalizeGatewayURL("ftp://pay.example.com")
	require.Error(t, err)

	_, err = ValidateNotifyURL("https://mw.example.com/api/yunding/notify?source=prod")
	require.NoError(t, err)
	_, err = ValidateNotifyURL("http://localhost:3000/api/yunding/notify")
	require.NoError(t, err)
	_, err = ValidateNotifyURL("http://mw.example.com/api/yunding/notify")
	require.Error(t, err)
	_, err = ValidateNotifyURL("https://user@mw.example.com/api/yunding/notify")
	require.Error(t, err)
	_, err = ValidateNotifyURL("https://mw.example.com/api/yunding/notify#frag")
	require.Error(t, err)

	_, err = ValidatePaymentURL("https://cashier.example.com/pay?id=1")
	require.NoError(t, err)
	_, err = ValidatePaymentURL("http://[::1]:8080/pay?id=1")
	require.NoError(t, err)
	_, err = ValidatePaymentURL("http://cashier.example.com/pay?id=1")
	require.Error(t, err)
	_, err = ValidatePaymentURL("https://user:pass@cashier.example.com/pay")
	require.Error(t, err)

	require.NoError(t, ValidateCallbackIPs(""))
	require.NoError(t, ValidateCallbackIPs("8.217.165.200, 10.0.0.0/24"))
	require.Error(t, ValidateCallbackIPs(",,,"))
	require.Error(t, ValidateCallbackIPs("not-an-ip"))
	require.Error(t, ValidateCallbackIPs("8.217.165.200, bad-cidr/99"))
}

func TestIsAllowedCallbackIP(t *testing.T) {
	assert.True(t, IsAllowedCallbackIP("1.2.3.4", ""))
	assert.True(t, IsAllowedCallbackIP("8.217.165.200", "8.217.165.200"))
	assert.True(t, IsAllowedCallbackIP("8.217.165.200", "10.0.0.1, 8.217.165.0/24"))
	assert.True(t, IsAllowedCallbackIP("::ffff:8.217.165.200", "8.217.165.200"))
	assert.False(t, IsAllowedCallbackIP("8.217.165.201", "8.217.165.200"))
	assert.False(t, IsAllowedCallbackIP("not-an-ip", "8.217.165.200"))
	assert.False(t, IsAllowedCallbackIP("8.217.165.200", ",,,"))
	assert.False(t, IsAllowedCallbackIP("8.217.165.200", "not-an-ip"))
}

func TestAmountsMatch(t *testing.T) {
	assert.True(t, AmountsMatch(100.00, "100"))
	assert.True(t, AmountsMatch(100.00, "100.00"))
	assert.True(t, AmountsMatch(7.30, "7.3"))
	assert.True(t, AmountsMatch(7.30, "7.30"))
	assert.True(t, AmountsMatch(7.30, "7.300"))
	assert.False(t, AmountsMatch(7.30, "7.299"))
	assert.False(t, AmountsMatch(7.30, "7.301"))
	assert.False(t, AmountsMatch(7.30, "7.31"))
	assert.False(t, AmountsMatch(10.00, "0"))
	assert.False(t, AmountsMatch(10.00, "-10"))
	assert.False(t, AmountsMatch(10.00, "abc"))
}

func TestParseAndVerifyNotifyPayload(t *testing.T) {
	const secret = "test-secret-key"
	raw := map[string]string{
		"merchantOrderNo": "YD1NOabc123",
		"orderNo":         "YD2128347443241164800",
		"orderType":       OrderStatusSuccess,
		"origAmount":      "100",
	}
	sig := Sign(raw, secret)

	t.Run("json string fields", func(t *testing.T) {
		body, err := common.Marshal(map[string]any{
			"merchantOrderNo": raw["merchantOrderNo"],
			"orderNo":         raw["orderNo"],
			"orderType":       raw["orderType"],
			"origAmount":      raw["origAmount"],
			"sign":            sig,
		})
		require.NoError(t, err)

		payload, err := ParseNotifyPayload(http.MethodPost, body, "application/json", nil)
		require.NoError(t, err)
		assert.Equal(t, raw["merchantOrderNo"], payload.MerchantOrderNo)
		assert.Equal(t, "100", payload.OrigAmount)
		assert.True(t, VerifyNotify(payload, secret))
	})

	t.Run("json numeric fields preserve literal", func(t *testing.T) {
		body := []byte(`{"merchantOrderNo":"YD1NOabc123","orderNo":"YD2128347443241164800","orderType":3,"origAmount":100,"sign":"` + sig + `"}`)
		payload, err := ParseNotifyPayload(http.MethodPost, body, "application/json", nil)
		require.NoError(t, err)
		assert.Equal(t, "3", payload.OrderType)
		assert.Equal(t, "100", payload.OrigAmount)
		assert.True(t, VerifyNotify(payload, secret))
	})

	t.Run("post form body takes precedence over url query", func(t *testing.T) {
		form := url.Values{
			"merchantOrderNo": {raw["merchantOrderNo"]},
			"orderNo":         {raw["orderNo"]},
			"orderType":       {raw["orderType"]},
			"origAmount":      {raw["origAmount"]},
			"sign":            {sig},
		}
		query := url.Values{"source": {"prod"}}
		payload, err := ParseNotifyPayload(http.MethodPost, []byte(form.Encode()), "application/x-www-form-urlencoded", query)
		require.NoError(t, err)
		assert.Equal(t, raw["merchantOrderNo"], payload.MerchantOrderNo)
		assert.True(t, VerifyNotify(payload, secret))
	})

	t.Run("rejects duplicate form keys", func(t *testing.T) {
		_, err := ParseNotifyPayload(http.MethodPost, []byte("merchantOrderNo=A&merchantOrderNo=B&origAmount=100"), "application/x-www-form-urlencoded", nil)
		require.Error(t, err)
	})

	t.Run("query fallback when body empty", func(t *testing.T) {
		query := url.Values{
			"merchantOrderNo": {raw["merchantOrderNo"]},
			"orderNo":         {raw["orderNo"]},
			"orderType":       {raw["orderType"]},
			"origAmount":      {raw["origAmount"]},
			"sign":            {sig},
		}
		payload, err := ParseNotifyPayload(http.MethodPost, nil, "application/x-www-form-urlencoded", query)
		require.NoError(t, err)
		assert.True(t, VerifyNotify(payload, secret))
	})
}

func TestClientCreateAndQueryOrder(t *testing.T) {
	const secret = "unit-test-secret"
	var lastPath string
	var lastBody map[string]string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastPath = r.URL.Path
		var payload map[string]string
		require.NoError(t, common.DecodeJson(r.Body, &payload))
		lastBody = payload
		require.True(t, Verify(payload, payload["sign"], secret))

		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/api/order/create":
			_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"paymentUrl":"https://pay.example.com/checkout?id=1","orderNo":"YD999"}}`))
		case "/v1/api/order/query":
			_, _ = w.Write([]byte(`{"code":0,"msg":"Success","data":{"orderType":"3","merchantOrderNo":"YD1NOabc","origAmount":"100","orderNo":"YD999"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client, err := NewClient(Config{
		GatewayURL:   srv.URL + "/",
		MerchantCode: "MCH001",
		APIKey:       secret,
	}, srv.Client())
	require.NoError(t, err)

	createRes, err := client.CreateOrder(context.Background(), CreateOrderArgs{
		Amount:          "100.00",
		ChannelCode:     "8019",
		MerchantOrderNo: "YD1NOabc",
		NotifyURL:       "https://mw.example.com/api/yunding/notify",
	})
	require.NoError(t, err)
	assert.Equal(t, "/v1/api/order/create", lastPath)
	assert.Equal(t, "8019", lastBody["code"])
	assert.Equal(t, "https://pay.example.com/checkout?id=1", createRes.PaymentURL)
	assert.Equal(t, "YD999", createRes.OrderNo)

	queryRes, err := client.QueryOrder(context.Background(), QueryOrderArgs{
		MerchantOrderNo: "YD1NOabc",
	})
	require.NoError(t, err)
	assert.Equal(t, "/v1/api/order/query", lastPath)
	assert.Equal(t, FlexString("3"), queryRes.OrderType)
	assert.Equal(t, FlexString("100"), queryRes.OrigAmount)
}

func TestClientAPIErrorAndRedirectBlock(t *testing.T) {
	t.Run("returns typed APIError on gateway rejection", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"code":41006,"msg":"channel unavailable"}`))
		}))
		defer srv.Close()

		client, err := NewClient(Config{
			GatewayURL:   srv.URL,
			MerchantCode: "MCH001",
			APIKey:       "secret",
		}, srv.Client())
		require.NoError(t, err)

		_, err = client.CreateOrder(context.Background(), CreateOrderArgs{
			Amount:          "100.00",
			ChannelCode:     "8019",
			MerchantOrderNo: "YD1",
			NotifyURL:       "https://mw.example.com/api/yunding/notify",
		})
		require.Error(t, err)
		var apiErr *APIError
		require.True(t, errors.As(err, &apiErr))
		assert.Equal(t, 41006, apiErr.Code)
	})

	t.Run("default client blocks redirects", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "https://evil.example.com/steal", http.StatusFound)
		}))
		defer srv.Close()

		client, err := NewClient(Config{
			GatewayURL:   srv.URL,
			MerchantCode: "MCH001",
			APIKey:       "secret",
		}, nil)
		require.NoError(t, err)

		_, err = client.CreateOrder(context.Background(), CreateOrderArgs{
			Amount:          "100.00",
			ChannelCode:     "8019",
			MerchantOrderNo: "YD1",
			NotifyURL:       "https://mw.example.com/api/yunding/notify",
		})
		require.Error(t, err)
		var apiErr *APIError
		assert.False(t, errors.As(err, &apiErr))
	})
}
