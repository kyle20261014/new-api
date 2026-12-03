package constant

// YundingPayMethod defines the display and channel code mapping for YundingPay payment methods.
type YundingPayMethod struct {
	Name     string `json:"name"`
	Icon     string `json:"icon"`
	Code     string `json:"code"`
	MinTopUp int    `json:"min_topup,omitempty"`
}

// DefaultYundingPayMethods is the default list of supported YundingPay channels.
var DefaultYundingPayMethods = []YundingPayMethod{
	{Name: "Alipay", Icon: "SiAlipay", Code: "8019"},
}
