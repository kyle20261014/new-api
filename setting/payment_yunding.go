package setting

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/internal/mowan/yunding"
	"github.com/shopspring/decimal"
)

const (
	DefaultYundingUnitPrice = 7.3
	DefaultYundingMinTopUp  = 1
)

// YundingConfig is an immutable runtime snapshot of YundingPay settings.
type YundingConfig struct {
	Enabled      bool
	GatewayUrl   string
	MerchantCode string
	ApiKey       string
	NotifyUrl    string
	CallbackIPs  string
	UnitPrice    float64
	MinTopUp     int
	PayMethods   []constant.YundingPayMethod
}

// WebhookConfigured reports whether the credentials required to authenticate callbacks are valid.
func (c YundingConfig) WebhookConfigured() bool {
	if _, err := yunding.NormalizeGatewayURL(c.GatewayUrl); err != nil {
		return false
	}
	return strings.TrimSpace(c.MerchantCode) != "" && strings.TrimSpace(c.ApiKey) != ""
}

// TopUpConfigured reports whether the gateway can create top-up and subscription orders.
func (c YundingConfig) TopUpConfigured() bool {
	return c.WebhookConfigured() && len(c.PayMethods) > 0
}

var (
	yundingConfigMu sync.RWMutex
	yundingConfig   = defaultYundingConfig()
)

func defaultYundingConfig() YundingConfig {
	return YundingConfig{
		UnitPrice:  DefaultYundingUnitPrice,
		MinTopUp:   DefaultYundingMinTopUp,
		PayMethods: copyDefaultYundingPayMethods(),
	}
}

// DefaultYundingConfig returns the default disabled runtime snapshot.
func DefaultYundingConfig() YundingConfig {
	return defaultYundingConfig()
}

// YundingOptionKeys returns all persisted Option table keys owned by YundingPay.
func YundingOptionKeys() []string {
	return []string{
		"YundingEnabled",
		"YundingGatewayUrl",
		"YundingMerchantCode",
		"YundingApiKey",
		"YundingNotifyUrl",
		"YundingCallbackIPs",
		"YundingUnitPrice",
		"YundingMinTopUp",
		"YundingPayMethods",
	}
}

// DefaultYundingOptions returns the default persisted OptionMap entries for YundingPay.
func DefaultYundingOptions() map[string]string {
	return map[string]string{
		"YundingEnabled":      "false",
		"YundingGatewayUrl":   "",
		"YundingMerchantCode": "",
		"YundingApiKey":       "",
		"YundingNotifyUrl":    "",
		"YundingCallbackIPs":  "",
		"YundingUnitPrice":    strconv.FormatFloat(DefaultYundingUnitPrice, 'f', -1, 64),
		"YundingMinTopUp":     strconv.Itoa(DefaultYundingMinTopUp),
		"YundingPayMethods":   YundingPayMethods2JsonString(),
	}
}

// IsYundingOptionKey reports whether key is a persisted YundingPay option.
func IsYundingOptionKey(key string) bool {
	switch key {
	case "YundingEnabled",
		"YundingGatewayUrl",
		"YundingMerchantCode",
		"YundingApiKey",
		"YundingNotifyUrl",
		"YundingCallbackIPs",
		"YundingUnitPrice",
		"YundingMinTopUp",
		"YundingPayMethods":
		return true
	default:
		return false
	}
}

// IsYundingReadOnlyOptionKey reports whether key is a virtual read-only YundingPay option.
func IsYundingReadOnlyOptionKey(key string) bool {
	return key == "YundingKeyConfigured" || key == "YundingDefaultNotifyUrl"
}

// GetYundingConfig returns a thread-safe deep copy of the current YundingPay configuration snapshot.
func GetYundingConfig() YundingConfig {
	yundingConfigMu.RLock()
	cfg := yundingConfig
	methods := make([]constant.YundingPayMethod, len(cfg.PayMethods))
	copy(methods, cfg.PayMethods)
	yundingConfigMu.RUnlock()
	cfg.PayMethods = methods
	return cfg
}

// SetYundingConfig replaces the active YundingPay runtime snapshot safely.
func SetYundingConfig(cfg YundingConfig) {
	normalized := normalizeYundingConfig(cfg)
	yundingConfigMu.Lock()
	yundingConfig = normalized
	yundingConfigMu.Unlock()
}

// ParseYundingConfigFromMap strictly builds and validates a complete YundingConfig from
// DefaultYundingOptions overlaid with opts. Unlike lenient parsing, invalid values are
// returned as errors so admin views and runtime snapshots never diverge silently.
func ParseYundingConfigFromMap(opts map[string]string) (YundingConfig, map[string]string, error) {
	merged := DefaultYundingOptions()
	for key, value := range opts {
		if IsYundingOptionKey(key) {
			merged[key] = value
		}
	}
	cfg, err := ApplyYundingOptionsToConfig(defaultYundingConfig(), merged)
	if err != nil {
		return YundingConfig{}, nil, err
	}
	if err := ValidateYundingFinalConfig(cfg); err != nil {
		return YundingConfig{}, nil, err
	}
	return cfg, merged, nil
}

// SyncYundingConfigFromOptionMap strictly parses opts and publishes the resulting snapshot if valid.
// Callers may hold common.OptionMapRWMutex; this function never acquires OptionMapRWMutex.
func SyncYundingConfigFromOptionMap(opts map[string]string) error {
	cfg, _, err := ParseYundingConfigFromMap(opts)
	if err != nil {
		return err
	}
	SetYundingConfig(cfg)
	return nil
}

// ApplyYundingOptionsToConfig validates and applies option updates onto a copy of base.
func ApplyYundingOptionsToConfig(base YundingConfig, updates map[string]string) (YundingConfig, error) {
	cfg := normalizeYundingConfig(base)
	for key, value := range updates {
		if !IsYundingOptionKey(key) && !IsYundingReadOnlyOptionKey(key) {
			continue
		}
		if err := ValidateYundingOption(key, value); err != nil {
			return YundingConfig{}, err
		}
		trimmed := strings.TrimSpace(value)
		switch key {
		case "YundingEnabled":
			cfg.Enabled = trimmed == "true"
		case "YundingGatewayUrl":
			cfg.GatewayUrl = trimmed
		case "YundingMerchantCode":
			cfg.MerchantCode = trimmed
		case "YundingApiKey":
			cfg.ApiKey = trimmed
		case "YundingNotifyUrl":
			cfg.NotifyUrl = trimmed
		case "YundingCallbackIPs":
			cfg.CallbackIPs = trimmed
		case "YundingUnitPrice":
			parsed, _ := strconv.ParseFloat(trimmed, 64)
			cfg.UnitPrice = parsed
		case "YundingMinTopUp":
			parsed, _ := strconv.Atoi(trimmed)
			cfg.MinTopUp = parsed
		case "YundingPayMethods":
			cfg.PayMethods = parseYundingPayMethodsSnapshot(trimmed)
		}
	}
	return normalizeYundingConfig(cfg), nil
}

// ValidateYundingOption validates a single YundingPay option key/value pair.
func ValidateYundingOption(key string, value string) error {
	if IsYundingReadOnlyOptionKey(key) {
		return common.NewMessage("YundingPay status field is read-only")
	}
	trimmed := strings.TrimSpace(value)
	switch key {
	case "YundingEnabled":
		if trimmed != "true" && trimmed != "false" {
			return common.NewMessage("YundingEnabled must be true or false")
		}
		return nil
	case "YundingGatewayUrl":
		if trimmed == "" {
			return nil
		}
		if _, err := yunding.NormalizeGatewayURL(trimmed); err != nil {
			return common.NewMessage("Invalid YundingPay gateway URL")
		}
		return nil
	case "YundingMerchantCode", "YundingApiKey":
		return nil
	case "YundingNotifyUrl":
		if trimmed == "" {
			return nil
		}
		if _, err := yunding.ValidateNotifyURL(trimmed); err != nil {
			return common.NewMessage("Invalid YundingPay callback URL")
		}
		return nil
	case "YundingCallbackIPs":
		if err := yunding.ValidateCallbackIPs(trimmed); err != nil {
			return common.NewMessage("Invalid YundingPay callback IP allowlist")
		}
		return nil
	case "YundingUnitPrice":
		parsed, err := strconv.ParseFloat(trimmed, 64)
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) || parsed < 0 {
			return common.NewMessage("YundingPay unit price must be a non-negative number")
		}
		return nil
	case "YundingMinTopUp":
		parsed, err := strconv.Atoi(trimmed)
		if err != nil || parsed < 1 {
			return common.NewMessage("YundingPay minimum top-up quantity must be an integer greater than or equal to 1")
		}
		return nil
	case "YundingPayMethods":
		return ValidateYundingPayMethodsJSON(trimmed)
	default:
		return nil
	}
}

// ValidateYundingFinalConfig validates the combined YundingPay configuration.
// When Enabled is true, gateway URL, merchant code, API key, and at least one payment channel are required.
func ValidateYundingFinalConfig(cfg YundingConfig) error {
	if strings.TrimSpace(cfg.GatewayUrl) != "" {
		if _, err := yunding.NormalizeGatewayURL(cfg.GatewayUrl); err != nil {
			return common.NewMessage("Invalid YundingPay gateway URL")
		}
	}
	if strings.TrimSpace(cfg.NotifyUrl) != "" {
		if _, err := yunding.ValidateNotifyURL(cfg.NotifyUrl); err != nil {
			return common.NewMessage("Invalid YundingPay callback URL")
		}
	}
	if err := yunding.ValidateCallbackIPs(cfg.CallbackIPs); err != nil {
		return common.NewMessage("Invalid YundingPay callback IP allowlist")
	}
	if math.IsNaN(cfg.UnitPrice) || math.IsInf(cfg.UnitPrice, 0) || cfg.UnitPrice < 0 {
		return common.NewMessage("YundingPay unit price must be a non-negative number")
	}
	if cfg.MinTopUp < 1 {
		return common.NewMessage("YundingPay minimum top-up quantity must be an integer greater than or equal to 1")
	}
	if !cfg.Enabled {
		return nil
	}
	if strings.TrimSpace(cfg.GatewayUrl) == "" {
		return common.NewMessage("YundingPay gateway URL is required")
	}
	if strings.TrimSpace(cfg.MerchantCode) == "" {
		return common.NewMessage("YundingPay merchant code is required")
	}
	if strings.TrimSpace(cfg.ApiKey) == "" {
		return common.NewMessage("YundingPay API key is required")
	}
	if len(cfg.PayMethods) == 0 {
		return common.NewMessage("At least one YundingPay payment channel is required")
	}
	return nil
}

// GetYundingPayMethods returns a copy of the configured YundingPay channels.
func GetYundingPayMethods() []constant.YundingPayMethod {
	return GetYundingConfig().PayMethods
}

// ValidateYundingPayMethodsJSON validates a raw JSON array of YundingPayMethod entries.
func ValidateYundingPayMethodsJSON(jsonStr string) error {
	trimmed := strings.TrimSpace(jsonStr)
	if trimmed == "" {
		return nil
	}
	var methods []constant.YundingPayMethod
	if err := common.UnmarshalJsonStr(trimmed, &methods); err != nil {
		return fmt.Errorf("invalid YundingPayMethods JSON: %w", err)
	}
	minPositiveLimit := decimal.NewFromFloat(0.01)
	seenCodes := make(map[string]struct{}, len(methods))
	for i, method := range methods {
		if strings.TrimSpace(method.Name) == "" {
			return fmt.Errorf("YundingPayMethods[%d]: name is required", i)
		}
		code := strings.TrimSpace(method.Code)
		if code == "" {
			return fmt.Errorf("YundingPayMethods[%d]: code is required", i)
		}
		if _, exists := seenCodes[code]; exists {
			return fmt.Errorf("YundingPayMethods[%d]: duplicate channel code %q", i, code)
		}
		seenCodes[code] = struct{}{}
		if math.IsNaN(method.MinTopUp) || math.IsInf(method.MinTopUp, 0) || method.MinTopUp < 0 {
			return fmt.Errorf("YundingPayMethods[%d]: min_topup must be non-negative", i)
		}
		if math.IsNaN(method.MaxTopUp) || math.IsInf(method.MaxTopUp, 0) || method.MaxTopUp < 0 {
			return fmt.Errorf("YundingPayMethods[%d]: max_topup must be non-negative", i)
		}
		minRounded := decimal.NewFromFloat(method.MinTopUp).Round(2)
		maxRounded := decimal.NewFromFloat(method.MaxTopUp).Round(2)
		if method.MinTopUp > 0 && minRounded.LessThan(minPositiveLimit) {
			return fmt.Errorf("YundingPayMethods[%d]: min_topup must be 0 or at least 0.01", i)
		}
		if method.MaxTopUp > 0 && maxRounded.LessThan(minPositiveLimit) {
			return fmt.Errorf("YundingPayMethods[%d]: max_topup must be 0 or at least 0.01", i)
		}
		if method.MaxTopUp > 0 && minRounded.GreaterThan(maxRounded) {
			return fmt.Errorf("YundingPayMethods[%d]: max_topup cannot be less than min_topup", i)
		}
	}
	return nil
}

// SetYundingPayMethods serializes the channel list into OptionMap and updates the runtime snapshot.
func SetYundingPayMethods(methods []constant.YundingPayMethod) error {
	normalized := normalizeYundingPayMethods(methods)
	jsonBytes, err := common.Marshal(normalized)
	if err != nil {
		return err
	}
	common.OptionMapRWMutex.Lock()
	if common.OptionMap == nil {
		common.OptionMap = make(map[string]string)
	}
	common.OptionMap["YundingPayMethods"] = string(jsonBytes)
	yundingConfigMu.Lock()
	yundingConfig.PayMethods = normalized
	yundingConfigMu.Unlock()
	common.OptionMapRWMutex.Unlock()
	return nil
}

func normalizeYundingConfig(cfg YundingConfig) YundingConfig {
	unitPrice := cfg.UnitPrice
	if math.IsNaN(unitPrice) || math.IsInf(unitPrice, 0) || unitPrice < 0 {
		unitPrice = 0
	}
	minTopUp := cfg.MinTopUp
	if minTopUp < 1 {
		minTopUp = DefaultYundingMinTopUp
	}
	return YundingConfig{
		Enabled:      cfg.Enabled,
		GatewayUrl:   strings.TrimSpace(cfg.GatewayUrl),
		MerchantCode: strings.TrimSpace(cfg.MerchantCode),
		ApiKey:       strings.TrimSpace(cfg.ApiKey),
		NotifyUrl:    strings.TrimSpace(cfg.NotifyUrl),
		CallbackIPs:  strings.TrimSpace(cfg.CallbackIPs),
		UnitPrice:    unitPrice,
		MinTopUp:     minTopUp,
		PayMethods:   normalizeYundingPayMethods(cfg.PayMethods),
	}
}

func parseYundingPayMethodsSnapshot(jsonStr string) []constant.YundingPayMethod {
	trimmed := strings.TrimSpace(jsonStr)
	if trimmed == "" {
		return copyDefaultYundingPayMethods()
	}
	var methods []constant.YundingPayMethod
	if err := common.UnmarshalJsonStr(trimmed, &methods); err != nil {
		return copyDefaultYundingPayMethods()
	}
	return normalizeYundingPayMethods(methods)
}

func copyDefaultYundingPayMethods() []constant.YundingPayMethod {
	cp := make([]constant.YundingPayMethod, len(constant.DefaultYundingPayMethods))
	copy(cp, constant.DefaultYundingPayMethods)
	return cp
}

func normalizeYundingPayMethods(methods []constant.YundingPayMethod) []constant.YundingPayMethod {
	normalized := make([]constant.YundingPayMethod, 0, len(methods))
	for _, method := range methods {
		name := strings.TrimSpace(method.Name)
		code := strings.TrimSpace(method.Code)
		if name == "" || code == "" {
			continue
		}
		minTopUp := method.MinTopUp
		if math.IsNaN(minTopUp) || math.IsInf(minTopUp, 0) || minTopUp < 0 {
			minTopUp = 0
		} else if minTopUp > 0 {
			minTopUp = decimal.NewFromFloat(minTopUp).Round(2).InexactFloat64()
		}
		maxTopUp := method.MaxTopUp
		if math.IsNaN(maxTopUp) || math.IsInf(maxTopUp, 0) || maxTopUp < 0 {
			maxTopUp = 0
		} else if maxTopUp > 0 {
			maxTopUp = decimal.NewFromFloat(maxTopUp).Round(2).InexactFloat64()
		}
		if maxTopUp > 0 && minTopUp > maxTopUp {
			maxTopUp = minTopUp
		}
		normalized = append(normalized, constant.YundingPayMethod{
			Name:     name,
			Icon:     strings.TrimSpace(method.Icon),
			Code:     code,
			MinTopUp: minTopUp,
			MaxTopUp: maxTopUp,
		})
	}
	return normalized
}

// YundingPayMethods2JsonString returns the default channel list as a JSON string for InitOptionMap.
func YundingPayMethods2JsonString() string {
	jsonBytes, err := common.Marshal(constant.DefaultYundingPayMethods)
	if err != nil {
		return "[]"
	}
	return string(jsonBytes)
}
