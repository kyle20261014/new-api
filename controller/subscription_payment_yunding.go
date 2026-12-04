package controller

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/yunding"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

type SubscriptionYundingPayRequest struct {
	PlanId         int    `json:"plan_id"`
	PayMethodIndex *int   `json:"pay_method_index"`
	PayMethodCode  string `json:"pay_method_code"`
}

func calculateYundingSubscriptionOrderMoney(plan *model.SubscriptionPlan) (decimal.Decimal, error) {
	orderMoney := decimal.NewFromFloat(plan.PriceAmount)
	if !strings.EqualFold(strings.TrimSpace(plan.Currency), "CNY") {
		exchangeRate := operation_setting.USDExchangeRate
		if math.IsNaN(exchangeRate) || math.IsInf(exchangeRate, 0) || exchangeRate <= 0 {
			return decimal.Zero, errors.New("invalid USD exchange rate")
		}
		orderMoney = orderMoney.Mul(decimal.NewFromFloat(exchangeRate))
	}
	return orderMoney.Round(2), nil
}

func SubscriptionRequestYundingPay(c *gin.Context) {
	if !requirePaymentCompliance(c) {
		return
	}
	cfg := setting.GetYundingConfig()
	if !cfg.Enabled || !cfg.TopUpConfigured() {
		common.ApiErrorT(c, "YundingPay payment is not enabled")
		return
	}

	var req SubscriptionYundingPayRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.PlanId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	plan, err := model.GetSubscriptionPlanById(req.PlanId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !plan.Enabled {
		common.ApiErrorT(c, "Subscription plan is not enabled")
		return
	}
	if plan.PriceAmount < 0.01 {
		common.ApiErrorT(c, "Plan amount is too low")
		return
	}

	method, err := resolveYundingPayMethod(cfg, req.PayMethodCode, req.PayMethodIndex)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if user == nil {
		common.ApiErrorT(c, "User does not exist")
		return
	}

	if plan.MaxPurchasePerUser > 0 {
		count, err := model.CountUserSubscriptionsByPlan(userId, plan.Id)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if count >= int64(plan.MaxPurchasePerUser) {
			common.ApiErrorT(c, "Purchase limit for this plan has been reached")
			return
		}
	}

	orderMoney, err := calculateYundingSubscriptionOrderMoney(plan)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay subscription currency conversion failed user_id=%d plan_id=%d error=%q", userId, plan.Id, err.Error()))
		common.ApiErrorT(c, "Payment configuration error")
		return
	}
	if orderMoney.LessThan(decimal.NewFromFloat(0.01)) {
		common.ApiErrorT(c, "Plan amount is too low")
		return
	}
	if err := validateYundingChannelAmountLimits(orderMoney, &method); err != nil {
		common.ApiError(c, err)
		return
	}

	client, err := getYundingClient(cfg)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay subscription client initialization failed user_id=%d plan_id=%d error=%q", userId, plan.Id, err.Error()))
		common.ApiErrorT(c, "Payment information has not been configured by administrator")
		return
	}

	notifyURL, err := getYundingNotifyURL(cfg)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay subscription callback URL invalid user_id=%d plan_id=%d error=%q", userId, plan.Id, err.Error()))
		common.ApiErrorT(c, "Callback URL configuration error")
		return
	}

	tradeNo := fmt.Sprintf("%s%dNO%s%d", yundingSubscriptionTradePrefix, userId, common.GetRandomString(6), time.Now().Unix())
	order := &model.SubscriptionOrder{
		UserId:          userId,
		PlanId:          plan.Id,
		Money:           orderMoney.InexactFloat64(),
		TradeNo:         tradeNo,
		PaymentMethod:   model.PaymentMethodYunding,
		PaymentProvider: model.PaymentProviderYunding,
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err := order.Insert(); err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to create subscription order user_id=%d plan_id=%d trade_no=%s error=%q", userId, plan.Id, tradeNo, err.Error()))
		common.ApiErrorT(c, "Failed to create order")
		return
	}

	result, err := client.CreateOrder(c.Request.Context(), yunding.CreateOrderArgs{
		Amount:          orderMoney.StringFixed(2),
		ChannelCode:     method.Code,
		MerchantOrderNo: tradeNo,
		NotifyURL:       notifyURL,
	})
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to create remote subscription order user_id=%d plan_id=%d trade_no=%s channel_code=%s error=%q", userId, plan.Id, tradeNo, method.Code, err.Error()))
		// Only expire the local order on an explicit business-level rejection from the gateway.
		// Uncertain transport/timeout/decode errors keep the order pending so a later valid callback can settle it.
		var apiErr *yunding.APIError
		if errors.As(err, &apiErr) {
			if expireErr := model.ExpireSubscriptionOrder(tradeNo, model.PaymentProviderYunding); expireErr != nil {
				logger.LogError(c.Request.Context(), common.LogText("YundingPay failed to expire subscription order trade_no=%s error=%q", tradeNo, expireErr.Error()))
			}
		}
		common.ApiErrorT(c, "Failed to start payment")
		return
	}

	logger.LogInfo(c.Request.Context(), common.LogText("YundingPay subscription order created user_id=%d plan_id=%d trade_no=%s remote_order_no=%s channel_code=%s plan_price=%.2f currency=%s money=%s", userId, plan.Id, tradeNo, result.OrderNo, method.Code, plan.PriceAmount, plan.Currency, orderMoney.StringFixed(2)))
	c.JSON(http.StatusOK, gin.H{
		"message": "success",
		"data": gin.H{
			"payment_url": result.PaymentURL,
			"order_id":    tradeNo,
		},
	})
}
