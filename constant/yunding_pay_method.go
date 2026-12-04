package constant

// YundingPayMethod defines the display, channel code, and CNY payable amount limits
// for YundingPay payment methods.
type YundingPayMethod struct {
	Name     string  `json:"name"`
	Icon     string  `json:"icon"`
	Code     string  `json:"code"`
	MinTopUp float64 `json:"min_topup,omitempty"`
	MaxTopUp float64 `json:"max_topup,omitempty"`
}

// DefaultYundingPayMethods is the default list of supported YundingPay channels.
var DefaultYundingPayMethods = []YundingPayMethod{
	{Name: "Alipay", Icon: "SiAlipay", Code: "8019"},
}
