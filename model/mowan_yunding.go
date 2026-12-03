package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// YundingTopUpOrder stores exact credited quota and display-currency metadata for YundingPay
// top-up orders in an isolated mowan_ extension table so upstream top_ups schema stays untouched.
type YundingTopUpOrder struct {
	TradeNo         string `gorm:"primaryKey;type:varchar(255)" json:"-"`
	UserID          int    `gorm:"index" json:"-"`
	DisplayCurrency string `gorm:"type:varchar(16)" json:"-"`
	DisplayAmount   int64  `json:"-"`
	CreditedQuota   int    `gorm:"type:bigint" json:"-"`
	CallbackPayload string `gorm:"type:text" json:"-"`
	CallbackTime    int64  `json:"-"`
	CreateTime      int64  `json:"-"`
}

func (YundingTopUpOrder) TableName() string {
	return "mowan_yunding_topups"
}

func MigrateYunding(db *gorm.DB) error {
	return db.AutoMigrate(&YundingTopUpOrder{})
}

func InsertYundingTopUpAttempt(topUp *TopUp, meta *YundingTopUpOrder) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(topUp).Error; err != nil {
			return err
		}
		if meta != nil {
			if err := tx.Create(meta).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func lookupYundingCreditedQuotaTx(tx *gorm.DB, tradeNo string) (int, bool, error) {
	if !tx.Migrator().HasTable(&YundingTopUpOrder{}) {
		return 0, false, nil
	}
	var meta YundingTopUpOrder
	if err := tx.Where("trade_no = ?", tradeNo).First(&meta).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return 0, false, nil
		}
		return 0, false, err
	}
	if meta.CreditedQuota <= 0 {
		return 0, false, nil
	}
	return meta.CreditedQuota, true, nil
}

func resolveYundingCreditedQuotaTx(tx *gorm.DB, topUp *TopUp) (int, error) {
	exactQuota, hasExact, err := lookupYundingCreditedQuotaTx(tx, topUp.TradeNo)
	if err != nil {
		return 0, err
	}
	if hasExact {
		return common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(int64(exactQuota)))
	}
	return common.WalletQuotaFromDecimalStrict(
		decimal.NewFromInt(topUp.Amount).Mul(decimal.NewFromFloat(common.QuotaPerUnit)),
	)
}

func PopulateYundingTopUpQuotas(topups []*TopUp) error {
	if len(topups) == 0 || !DB.Migrator().HasTable(&YundingTopUpOrder{}) {
		return nil
	}
	tradeNos := make([]string, 0, len(topups))
	for _, item := range topups {
		if item != nil && item.PaymentProvider == PaymentProviderYunding && item.TradeNo != "" {
			tradeNos = append(tradeNos, item.TradeNo)
		}
	}
	if len(tradeNos) == 0 {
		return nil
	}
	var rows []YundingTopUpOrder
	if err := DB.Where("trade_no IN ?", tradeNos).Find(&rows).Error; err != nil {
		return err
	}
	byTradeNo := make(map[string]int, len(rows))
	for _, row := range rows {
		if row.CreditedQuota > 0 {
			byTradeNo[row.TradeNo] = row.CreditedQuota
		}
	}
	for _, item := range topups {
		if item == nil {
			continue
		}
		if q, ok := byTradeNo[item.TradeNo]; ok {
			item.CreditedQuota = q
		}
	}
	return nil
}

func saveYundingTopUpCallbackPayloadTx(tx *gorm.DB, topUp *TopUp, rawPayload string, callbackTime int64) error {
	if topUp == nil || rawPayload == "" || !tx.Migrator().HasTable(&YundingTopUpOrder{}) {
		return nil
	}
	res := tx.Model(&YundingTopUpOrder{}).
		Where("trade_no = ?", topUp.TradeNo).
		Updates(map[string]any{
			"callback_payload": rawPayload,
			"callback_time":    callbackTime,
		})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected > 0 {
		return nil
	}
	return tx.Create(&YundingTopUpOrder{
		TradeNo:         topUp.TradeNo,
		UserID:          topUp.UserId,
		CallbackPayload: rawPayload,
		CallbackTime:    callbackTime,
		CreateTime:      topUp.CreateTime,
	}).Error
}

// SaveYundingTopUpCallbackPayload records verified non-success terminal callback payloads
// on the isolated mowan_yunding_topups row without overwriting an already-recorded payload.
func SaveYundingTopUpCallbackPayload(tradeNo string, rawPayload string) error {
	if tradeNo == "" || rawPayload == "" || !DB.Migrator().HasTable(&YundingTopUpOrder{}) {
		return nil
	}
	now := common.GetTimestamp()
	return DB.Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&YundingTopUpOrder{}).
			Where("trade_no = ? AND (callback_payload IS NULL OR callback_payload = '')", tradeNo).
			Updates(map[string]any{
				"callback_payload": rawPayload,
				"callback_time":    now,
			})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected > 0 {
			return nil
		}
		var count int64
		if err := tx.Model(&YundingTopUpOrder{}).Where("trade_no = ?", tradeNo).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return nil
		}
		var topUp TopUp
		if err := tx.Where("trade_no = ? AND payment_provider = ?", tradeNo, PaymentProviderYunding).First(&topUp).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		return tx.Create(&YundingTopUpOrder{
			TradeNo:         topUp.TradeNo,
			UserID:          topUp.UserId,
			CallbackPayload: rawPayload,
			CallbackTime:    now,
			CreateTime:      topUp.CreateTime,
		}).Error
	})
}
