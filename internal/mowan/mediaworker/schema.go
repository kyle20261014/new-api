package mediaworker

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"gorm.io/gorm"
)

func msgf(format string, args ...any) *common.Message {
	return common.NewMessage(fmt.Sprintf(format, args...))
}

const (
	JobStatusQueued    = "queued"
	JobStatusRunning   = "running"
	JobStatusSucceeded = "succeeded"
	JobStatusFailed    = "failed"
	JobStatusCancelled = "cancelled"

	SourceOriginUpload         = "upload"
	SourceOriginAsset          = "asset"
	SourceOriginGeneration     = "generation"
	SourceOriginChatAttachment = "chat_attachment"
	SourceOriginChatGenerated  = "chat_generated"
)

// MediaJob persists every user media processing run across SQLite, MySQL, and PostgreSQL.
// All JSON payloads are stored as plain string TEXT columns to remain 100% compatible with
// PostgreSQL simple-protocol drivers (never []byte / bytea).
type MediaJob struct {
	ID              string `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID          int    `gorm:"index;not null" json:"user_id"`
	ConversationID  string `gorm:"type:varchar(64);index;not null;default:''" json:"conversation_id"`
	SourceOrigin    string `gorm:"type:varchar(32);not null;default:'upload'" json:"source_origin"`
	Operation       string `gorm:"type:varchar(32);index;not null" json:"operation"`
	ParamsJSON      string `gorm:"column:params_json;type:text" json:"params_json"`
	InputRefsJSON   string `gorm:"column:input_refs_json;type:text" json:"input_refs_json"`
	Status          string `gorm:"type:varchar(24);index;not null;default:'queued'" json:"status"`
	OutputMime      string `gorm:"type:varchar(64);not null;default:''" json:"output_mime"`
	OutputFilename  string `gorm:"type:varchar(255);not null;default:''" json:"output_filename"`
	OutputSizeBytes int64  `gorm:"not null;default:0" json:"output_size_bytes"`
	OutputPath      string `gorm:"type:varchar(512);not null;default:''" json:"-"`
	OutputMetaJSON  string `gorm:"column:output_meta_json;type:text" json:"output_meta_json"`
	SavedAssetID    string `gorm:"type:varchar(64);not null;default:''" json:"saved_asset_id"`
	ErrorMessage    string `gorm:"type:text" json:"error_message"`
	CreatedAt       int64  `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt       int64  `gorm:"autoUpdateTime" json:"updated_at"`
}

func (MediaJob) TableName() string { return "mowan_media_jobs" }

func init() {
	workspace.RegisterMigration("mediaworker:mowan_media_jobs", Migrate)
	workspace.RegisterAssetReferenceCounter("mediaworker:jobs", func(ctx context.Context, db *gorm.DB, userID int, assetIDs []string, out map[string]*workspace.AssetReferenceSummary) error {
		idSet := make(map[string]struct{}, len(assetIDs))
		orConds := make([]string, 0, len(assetIDs)+1)
		orArgs := make([]any, 0, len(assetIDs)+1)
		orConds = append(orConds, "saved_asset_id IN ?")
		orArgs = append(orArgs, assetIDs)
		for _, id := range assetIDs {
			idSet[id] = struct{}{}
			orConds = append(orConds, "input_refs_json LIKE ?")
			orArgs = append(orArgs, "%"+id+"%")
		}
		var rows []struct {
			SavedAssetID  string
			InputRefsJSON string
		}
		if err := db.WithContext(ctx).Model(&MediaJob{}).
			Select("saved_asset_id, input_refs_json").
			Where("user_id = ?", userID).
			Where("("+strings.Join(orConds, " OR ")+")", orArgs...).
			Find(&rows).Error; err != nil {
			return err
		}
		for _, r := range rows {
			matched := map[string]struct{}{}
			if _, ok := idSet[r.SavedAssetID]; ok {
				matched[r.SavedAssetID] = struct{}{}
			}
			if strings.TrimSpace(r.InputRefsJSON) != "" {
				var refs []InputRef
				if common.UnmarshalJsonStr(r.InputRefsJSON, &refs) == nil {
					for _, ref := range refs {
						if _, ok := idSet[ref.ID]; ok {
							matched[ref.ID] = struct{}{}
						}
					}
				}
			}
			for aid := range matched {
				if s, ok := out[aid]; ok {
					s.MediaJobs++
				}
			}
		}
		return nil
	})
}

// Migrate idempotently migrates the mowan_media_jobs table.
func Migrate(db *gorm.DB) error {
	if db == nil {
		return errors.New("mediaworker database unavailable")
	}
	if err := db.AutoMigrate(&MediaJob{}); err != nil {
		return fmt.Errorf("migrate mowan_media_jobs: %w", err)
	}
	return nil
}
