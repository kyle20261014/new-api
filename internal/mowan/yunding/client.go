package yunding

import (
	"bytes"
	"context"
	"crypto/md5"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
)

const (
	OrderStatusWaiting   = "1"
	OrderStatusPending   = "2"
	OrderStatusSuccess   = "3"
	OrderStatusError     = "4"
	OrderStatusCancelled = "5"
	OrderStatusTimeout   = "6"

	defaultTimeout = 15 * time.Second
	maxResponseLen = 1 << 20 // 1 MiB
)

// APIError represents an explicit business-level rejection returned by YundingPay (code != 0).
// Callers may treat APIError as a definite failure to create/query an order, whereas
// transport/timeout/decode errors are uncertain and must not prematurely close pending orders.
type APIError struct {
	Code int
	Msg  string
}

func (e *APIError) Error() string {
	return fmt.Sprintf("yunding api error (code=%d): %s", e.Code, strings.TrimSpace(e.Msg))
}

// Config holds the credentials and endpoint settings for YundingPay.
type Config struct {
	GatewayURL   string
	MerchantCode string
	APIKey       string
}

// Client talks to the YundingPay HTTP API.
type Client struct {
	cfg        Config
	httpClient *http.Client
}

// NewClient validates cfg and creates a YundingPay client.
func NewClient(cfg Config, httpClient *http.Client) (*Client, error) {
	gateway, err := NormalizeGatewayURL(cfg.GatewayURL)
	if err != nil {
		return nil, err
	}
	merchantCode := strings.TrimSpace(cfg.MerchantCode)
	if merchantCode == "" {
		return nil, errors.New("yunding merchant code is required")
	}
	apiKey := strings.TrimSpace(cfg.APIKey)
	if apiKey == "" {
		return nil, errors.New("yunding API key is required")
	}
	if httpClient == nil {
		httpClient = &http.Client{
			Timeout: defaultTimeout,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				return errors.New("yunding gateway redirects are not allowed")
			},
		}
	}
	return &Client{
		cfg: Config{
			GatewayURL:   gateway,
			MerchantCode: merchantCode,
			APIKey:       apiKey,
		},
		httpClient: httpClient,
	}, nil
}

func isLoopbackHost(hostname string) bool {
	trimmed := strings.TrimSpace(hostname)
	if strings.EqualFold(trimmed, "localhost") {
		return true
	}
	addr, err := netip.ParseAddr(trimmed)
	return err == nil && addr.Unmap().IsLoopback()
}

func isAllowedURLScheme(parsed *url.URL) bool {
	if parsed.Scheme == "https" {
		return true
	}
	return parsed.Scheme == "http" && isLoopbackHost(parsed.Hostname())
}

// NormalizeGatewayURL validates and normalizes a gateway base URL (https required for remote hosts;
// http permitted only for loopback development/testing; no userinfo, query parameters, or fragments).
func NormalizeGatewayURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", errors.New("yunding gateway URL is required")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed == nil {
		return "", errors.New("invalid yunding gateway URL")
	}
	if !isAllowedURLScheme(parsed) || parsed.Host == "" {
		return "", errors.New("yunding gateway URL must use https (or http on loopback) with a valid host")
	}
	if parsed.User != nil {
		return "", errors.New("yunding gateway URL must not contain userinfo")
	}
	if parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" {
		return "", errors.New("yunding gateway URL must not contain query or fragment")
	}
	return strings.TrimRight(parsed.String(), "/"), nil
}

// ValidateNotifyURL checks that a callback notification URL uses https (or http on loopback)
// without userinfo or fragments.
func ValidateNotifyURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", errors.New("empty notify URL")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed == nil {
		return "", errors.New("invalid notify URL")
	}
	if !isAllowedURLScheme(parsed) || parsed.Host == "" {
		return "", errors.New("notify URL must use https (or http on loopback) with a valid host")
	}
	if parsed.User != nil {
		return "", errors.New("notify URL must not contain userinfo")
	}
	if parsed.Fragment != "" {
		return "", errors.New("notify URL must not contain fragment")
	}
	return trimmed, nil
}

// ValidatePaymentURL checks that a redirect target returned by YundingPay uses https
// (or http on loopback) without userinfo.
func ValidatePaymentURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", errors.New("empty payment URL")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed == nil {
		return "", errors.New("invalid payment URL")
	}
	if !isAllowedURLScheme(parsed) || parsed.Host == "" {
		return "", errors.New("payment URL must use https (or http on loopback)")
	}
	if parsed.User != nil {
		return "", errors.New("payment URL must not contain userinfo")
	}
	return trimmed, nil
}

// Sign computes the YundingPay MD5 signature (32-char lowercase hex).
// Non-empty parameters excluding "sign" are sorted in ASCII key order,
// joined as k=v with "&", and suffixed with "&secret=<apiKey>".
func Sign(params map[string]string, apiKey string) string {
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if k == "sign" || v == "" {
			continue
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var b strings.Builder
	for i, k := range keys {
		if i > 0 {
			b.WriteByte('&')
		}
		b.WriteString(k)
		b.WriteByte('=')
		b.WriteString(params[k])
	}
	if b.Len() > 0 {
		b.WriteByte('&')
	}
	b.WriteString("secret=")
	b.WriteString(apiKey)

	sum := md5.Sum([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}

// Verify checks a YundingPay MD5 signature using constant-time comparison.
func Verify(params map[string]string, sign string, apiKey string) bool {
	trimmedSign := strings.ToLower(strings.TrimSpace(sign))
	if len(trimmedSign) != 32 || strings.TrimSpace(apiKey) == "" {
		return false
	}
	expected := Sign(params, apiKey)
	return subtle.ConstantTimeCompare([]byte(expected), []byte(trimmedSign)) == 1
}

func splitCallbackIPTokens(allowList string) []string {
	return strings.FieldsFunc(strings.TrimSpace(allowList), func(r rune) bool {
		return r == ',' || r == ';' || r == '\n' || r == '\r' || r == ' ' || r == '\t'
	})
}

// ValidateCallbackIPs verifies that a non-empty allowlist contains at least one valid IP or CIDR
// and that every entry is syntactically valid.
func ValidateCallbackIPs(allowList string) error {
	trimmed := strings.TrimSpace(allowList)
	if trimmed == "" {
		return nil
	}
	tokens := splitCallbackIPTokens(trimmed)
	if len(tokens) == 0 {
		return errors.New("callback IP allowlist must contain at least one valid IP or CIDR")
	}
	for _, token := range tokens {
		if strings.Contains(token, "/") {
			if _, err := netip.ParsePrefix(token); err != nil {
				return fmt.Errorf("invalid callback CIDR %q", token)
			}
			continue
		}
		if _, err := netip.ParseAddr(token); err != nil {
			return fmt.Errorf("invalid callback IP %q", token)
		}
	}
	return nil
}

// IsAllowedCallbackIP reports whether clientIP matches an entry in a comma/whitespace-separated
// IP or CIDR allowlist. An empty allowlist permits all IPs; non-empty malformed allowlists fail closed.
func IsAllowedCallbackIP(clientIP string, allowList string) bool {
	trimmedList := strings.TrimSpace(allowList)
	if trimmedList == "" {
		return true
	}
	addr, err := netip.ParseAddr(strings.TrimSpace(clientIP))
	if err != nil {
		return false
	}
	addr = addr.Unmap()

	tokens := splitCallbackIPTokens(trimmedList)
	if len(tokens) == 0 {
		return false
	}
	for _, token := range tokens {
		if strings.Contains(token, "/") {
			if prefix, err := netip.ParsePrefix(token); err == nil && prefix.Contains(addr) {
				return true
			}
			continue
		}
		if allowedAddr, err := netip.ParseAddr(token); err == nil && allowedAddr.Unmap() == addr {
			return true
		}
	}
	return false
}

// AmountsMatch compares an expected float64 money value (rounded to 2 decimal places)
// against a raw decimal string without rounding the incoming value.
// For example, 7.30 matches "7.3", "7.30", and "7.300", while rejecting "7.299".
func AmountsMatch(expectedMoney float64, actualRaw string) bool {
	actual, err := decimal.NewFromString(strings.TrimSpace(actualRaw))
	if err != nil || !actual.IsPositive() {
		return false
	}
	expected := decimal.NewFromFloat(expectedMoney).Round(2)
	return expected.Equal(actual)
}

// CreateOrderArgs holds inputs for creating a payment order.
type CreateOrderArgs struct {
	Amount          string
	ChannelCode     string
	MerchantOrderNo string
	NotifyURL       string
}

type createOrderRequest struct {
	Amount          string `json:"amount"`
	Code            string `json:"code"`
	MerchantCode    string `json:"merchantCode"`
	MerchantOrderNo string `json:"merchantOrderNo"`
	NotifyURL       string `json:"notifyUrl"`
	Sign            string `json:"sign"`
}

// CreateOrderResult holds the data returned by /v1/api/order/create.
type CreateOrderResult struct {
	PaymentURL string `json:"paymentUrl"`
	OrderNo    string `json:"orderNo"`
}

type createOrderResponse struct {
	Code int                `json:"code"`
	Msg  string             `json:"msg"`
	Data *CreateOrderResult `json:"data"`
}

// CreateOrder creates an order on YundingPay and returns the checkout URL and platform order ID.
func (c *Client) CreateOrder(ctx context.Context, args CreateOrderArgs) (*CreateOrderResult, error) {
	amount := strings.TrimSpace(args.Amount)
	channelCode := strings.TrimSpace(args.ChannelCode)
	orderNo := strings.TrimSpace(args.MerchantOrderNo)
	notifyURL := strings.TrimSpace(args.NotifyURL)
	if amount == "" || channelCode == "" || orderNo == "" || notifyURL == "" {
		return nil, errors.New("missing required order parameters")
	}

	params := map[string]string{
		"amount":          amount,
		"code":            channelCode,
		"merchantCode":    c.cfg.MerchantCode,
		"merchantOrderNo": orderNo,
		"notifyUrl":       notifyURL,
	}
	payload := createOrderRequest{
		Amount:          amount,
		Code:            channelCode,
		MerchantCode:    c.cfg.MerchantCode,
		MerchantOrderNo: orderNo,
		NotifyURL:       notifyURL,
		Sign:            Sign(params, c.cfg.APIKey),
	}

	var resp createOrderResponse
	if err := c.postJSON(ctx, "/v1/api/order/create", payload, &resp); err != nil {
		return nil, err
	}
	if resp.Code != 0 {
		return nil, &APIError{Code: resp.Code, Msg: strings.TrimSpace(resp.Msg)}
	}
	if resp.Data == nil {
		return nil, errors.New("yunding create order returned empty data")
	}
	paymentURL, err := ValidatePaymentURL(resp.Data.PaymentURL)
	if err != nil {
		return nil, fmt.Errorf("yunding create order returned invalid paymentUrl: %w", err)
	}
	return &CreateOrderResult{
		PaymentURL: paymentURL,
		OrderNo:    strings.TrimSpace(resp.Data.OrderNo),
	}, nil
}

// QueryOrderArgs holds inputs for querying an order on YundingPay.
type QueryOrderArgs struct {
	MerchantOrderNo string
	OrderNo         string
}

type queryOrderRequest struct {
	MerchantCode    string `json:"merchantCode"`
	OrderNo         string `json:"orderNo,omitempty"`
	MerchantOrderNo string `json:"merchantOrderNo,omitempty"`
	Sign            string `json:"sign"`
}

// QueryOrderResult holds the data returned by /v1/api/order/query.
type QueryOrderResult struct {
	OrderType       FlexString `json:"orderType"`
	MerchantOrderNo FlexString `json:"merchantOrderNo"`
	OrigAmount      FlexString `json:"origAmount"`
	OrderNo         FlexString `json:"orderNo"`
}

type queryOrderResponse struct {
	Code int               `json:"code"`
	Msg  string            `json:"msg"`
	Data *QueryOrderResult `json:"data"`
}

// QueryOrder queries an order status on YundingPay.
func (c *Client) QueryOrder(ctx context.Context, args QueryOrderArgs) (*QueryOrderResult, error) {
	merchantOrderNo := strings.TrimSpace(args.MerchantOrderNo)
	orderNo := strings.TrimSpace(args.OrderNo)
	if merchantOrderNo == "" && orderNo == "" {
		return nil, errors.New("either merchantOrderNo or orderNo is required")
	}

	params := map[string]string{
		"merchantCode":    c.cfg.MerchantCode,
		"merchantOrderNo": merchantOrderNo,
		"orderNo":         orderNo,
	}
	payload := queryOrderRequest{
		MerchantCode:    c.cfg.MerchantCode,
		OrderNo:         orderNo,
		MerchantOrderNo: merchantOrderNo,
		Sign:            Sign(params, c.cfg.APIKey),
	}

	var resp queryOrderResponse
	if err := c.postJSON(ctx, "/v1/api/order/query", payload, &resp); err != nil {
		return nil, err
	}
	if resp.Code != 0 {
		return nil, &APIError{Code: resp.Code, Msg: strings.TrimSpace(resp.Msg)}
	}
	if resp.Data == nil {
		return nil, errors.New("yunding query order returned empty data")
	}
	return resp.Data, nil
}

func (c *Client) postJSON(ctx context.Context, path string, payload any, out any) error {
	bodyBytes, err := common.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.cfg.GatewayURL+path, bytes.NewReader(bodyBytes))
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("request yunding gateway: %w", err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseLen))
	if err != nil {
		return fmt.Errorf("read response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("yunding gateway returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}
	if err := common.Unmarshal(respBytes, out); err != nil {
		return fmt.Errorf("decode response: %w", err)
	}
	return nil
}

// FlexString accepts either a JSON string or a JSON number while preserving its exact literal text.
type FlexString string

func (f *FlexString) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		*f = ""
		return nil
	}
	if trimmed[0] == '"' {
		var s string
		if err := common.Unmarshal(trimmed, &s); err != nil {
			return err
		}
		*f = FlexString(s)
		return nil
	}
	if trimmed[0] == '{' || trimmed[0] == '[' {
		return errors.New("expected string or scalar value")
	}
	*f = FlexString(string(trimmed))
	return nil
}

// NotifyPayload represents a YundingPay asynchronous callback notification.
type NotifyPayload struct {
	MerchantOrderNo string
	OrigAmount      string
	OrderNo         string
	OrderType       string
	Sign            string
	RawParams       map[string]string
}

// ParseNotifyPayload parses either JSON or URL-encoded form/query callbacks while preserving
// exact parameter literals for signature verification. For POST form callbacks with a non-empty
// request body, the POST body takes precedence over URL query parameters.
func ParseNotifyPayload(method string, body []byte, contentType string, queryValues url.Values) (*NotifyPayload, error) {
	trimmed := bytes.TrimSpace(body)
	rawParams := make(map[string]string)

	if len(trimmed) > 0 && (trimmed[0] == '{' || strings.Contains(strings.ToLower(contentType), "application/json")) {
		var rawMap map[string]json.RawMessage
		if err := common.Unmarshal(trimmed, &rawMap); err != nil {
			return nil, fmt.Errorf("invalid JSON callback payload: %w", err)
		}
		for k, v := range rawMap {
			var fs FlexString
			if err := fs.UnmarshalJSON(v); err != nil {
				return nil, fmt.Errorf("invalid callback field %q: %w", k, err)
			}
			rawParams[k] = string(fs)
		}
	} else {
		var values url.Values
		switch {
		case strings.EqualFold(method, http.MethodPost) && len(trimmed) > 0:
			parsed, err := url.ParseQuery(string(trimmed))
			if err != nil {
				return nil, fmt.Errorf("invalid form callback payload: %w", err)
			}
			values = parsed
		case len(trimmed) > 0 && len(queryValues) == 0:
			parsed, err := url.ParseQuery(string(trimmed))
			if err != nil {
				return nil, fmt.Errorf("invalid form callback payload: %w", err)
			}
			values = parsed
		default:
			values = queryValues
		}
		for k, v := range values {
			if len(v) > 1 {
				return nil, fmt.Errorf("duplicate callback parameter %q", k)
			}
			if len(v) == 1 {
				rawParams[k] = v[0]
			}
		}
	}

	if len(rawParams) == 0 {
		return nil, errors.New("empty callback payload")
	}

	return &NotifyPayload{
		MerchantOrderNo: rawParams["merchantOrderNo"],
		OrigAmount:      rawParams["origAmount"],
		OrderNo:         rawParams["orderNo"],
		OrderType:       rawParams["orderType"],
		Sign:            rawParams["sign"],
		RawParams:       rawParams,
	}, nil
}

// VerifyNotify verifies the callback signature against the raw callback fields.
func VerifyNotify(payload *NotifyPayload, apiKey string) bool {
	if payload == nil || payload.MerchantOrderNo == "" || payload.OrderNo == "" || payload.OrderType == "" || payload.OrigAmount == "" {
		return false
	}
	params := payload.RawParams
	if len(params) == 0 {
		params = map[string]string{
			"merchantOrderNo": payload.MerchantOrderNo,
			"orderNo":         payload.OrderNo,
			"orderType":       payload.OrderType,
			"origAmount":      payload.OrigAmount,
		}
	}
	return Verify(params, payload.Sign, apiKey)
}
