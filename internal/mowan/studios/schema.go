package studios

import (
	"context"
	"database/sql/driver"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"gorm.io/gorm"
)

// StudioJSONMap stores map[string]any as a JSON string column.
// PG-safe: Value() always returns string (never []byte) for PostgreSQL simple protocol compatibility.
type StudioJSONMap map[string]any

func (m *StudioJSONMap) Scan(val any) error {
	raw, err := scanJSONRaw(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*m = StudioJSONMap{}
		return nil
	}
	var parsed map[string]any
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = map[string]any{}
	}
	*m = StudioJSONMap(parsed)
	return nil
}

func (m StudioJSONMap) Value() (driver.Value, error) {
	items := map[string]any(m)
	if items == nil {
		items = map[string]any{}
	}
	encoded, err := common.Marshal(items)
	if err != nil {
		return nil, err
	}
	return string(encoded), nil
}

func scanJSONRaw(val any) ([]byte, error) {
	if val == nil {
		return nil, nil
	}
	switch v := val.(type) {
	case []byte:
		return v, nil
	case string:
		return []byte(v), nil
	default:
		return nil, fmt.Errorf("unsupported JSON scan type %T", val)
	}
}

// StudioTaskOutput describes one generated deliverable (image, video, or audio clip).
type StudioTaskOutput struct {
	ID          string  `json:"id"`
	Kind        string  `json:"kind"` // image | video | audio
	URL         string  `json:"url"`
	MimeType    string  `json:"mime_type,omitempty"`
	Filename    string  `json:"filename,omitempty"`
	Title       string  `json:"title,omitempty"`
	CoverURL    string  `json:"cover_url,omitempty"`
	Width       int     `json:"width,omitempty"`
	Height      int     `json:"height,omitempty"`
	DurationSec float64 `json:"duration_sec,omitempty"`
	AssetID     string  `json:"asset_id,omitempty"`
}

// StudioRefAsset captures one attached reference asset slot for lossless Re-Edit backfill.
type StudioRefAsset struct {
	Slot        string  `json:"slot"` // referenceImage | firstFrame | lastFrame | referenceVideo | referenceAudio | personImage | lipReference | referenceDoc
	AssetID     string  `json:"asset_id,omitempty"`
	Kind        string  `json:"kind"` // image | video | audio | document
	Name        string  `json:"name"`
	URL         string  `json:"url"`
	MimeType    string  `json:"mime_type,omitempty"`
	DurationSec float64 `json:"duration_sec,omitempty"`
}

const (
	TaskStatusQueued    = "queued"
	TaskStatusRunning   = "running"
	TaskStatusSucceeded = "succeeded"
	TaskStatusFailed    = "failed"
	TaskStatusCancelled = "cancelled"

	RefundStatusNone            = "none"
	RefundStatusPending         = "pending"
	RefundStatusRefunded        = "refunded"
	RefundStatusPartialRefunded = "partial_refunded"

	VoiceStatusPendingActivation = "pending_activation"
	VoiceStatusActivePermanent   = "active_permanent"
	VoiceStatusExpired           = "expired"
	VoiceStatusDeleted           = "deleted"
)

// StudioTask persists user-mode unified async & sync studio tasks (A12–A15).
type StudioTask struct {
	ID                  string `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID              int    `gorm:"index;not null" json:"user_id"`
	Category            string `gorm:"type:varchar(24);index;not null" json:"category"` // image | video | audio
	ModelName           string `gorm:"type:varchar(191);index;not null" json:"model_name"`
	GatewayTaskID       string `gorm:"type:varchar(191);index;not null;default:''" json:"gateway_task_id"`
	Protocol            string `gorm:"type:varchar(40);not null;default:''" json:"protocol"` // openai_images | midjourney | task_plugin | suno | hailuo_music | tts | video_remix
	Status              string `gorm:"type:varchar(24);index;not null;default:'queued'" json:"status"`
	Prompt              string `gorm:"type:text" json:"prompt"`
	ParamsJSON          string `gorm:"column:params_json;type:text" json:"-"`
	OutputsJSON         string `gorm:"column:outputs_json;type:text" json:"-"`
	ReferenceAssetsJSON string `gorm:"column:reference_assets_json;type:text" json:"-"`
	ChannelID           int    `gorm:"not null;default:0" json:"channel_id"`
	ChannelName         string `gorm:"type:varchar(191);not null;default:''" json:"channel_name"`
	PreDeductedQuota    int64  `gorm:"not null;default:0" json:"pre_deducted_quota"`
	SettledQuota        int64  `gorm:"not null;default:0" json:"settled_quota"`
	RefundedQuota       int64  `gorm:"not null;default:0" json:"refunded_quota"`
	RefundStatus        string `gorm:"type:varchar(32);not null;default:'none'" json:"refund_status"`
	SmartDuration       bool   `gorm:"not null;default:false" json:"smart_duration"`
	SmartDurationMaxSec int    `gorm:"not null;default:0" json:"smart_duration_max_sec"`
	ActualDurationSec   int    `gorm:"not null;default:0" json:"actual_duration_sec"`
	UpstreamError       string `gorm:"type:text" json:"upstream_error"`
	Progress            int    `gorm:"not null;default:0" json:"progress"`
	CreatedAt           int64  `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt           int64  `gorm:"autoUpdateTime" json:"updated_at"`
	FinishedAt          int64  `gorm:"not null;default:0" json:"finished_at"`
}

func (StudioTask) TableName() string { return "mowan_studio_tasks" }

// PromptExpert stores official and user-created prompt writing experts (A13 & A14).
type PromptExpert struct {
	ID                string                    `gorm:"type:varchar(64);primaryKey" json:"id"`
	Kind              string                    `gorm:"type:varchar(16);index;not null" json:"kind"`  // image | video
	Scope             string                    `gorm:"type:varchar(16);index;not null" json:"scope"` // official | user
	UserID            int                       `gorm:"index;not null;default:0" json:"user_id"`
	Name              string                    `gorm:"type:varchar(120);not null" json:"name"`
	Description       string                    `gorm:"type:varchar(500);not null;default:''" json:"description"`
	Category          string                    `gorm:"type:varchar(64);not null;default:''" json:"category"`
	CoverURL          string                    `gorm:"type:varchar(512);not null;default:''" json:"cover_url"`
	AvatarURL         string                    `gorm:"type:varchar(512);not null;default:''" json:"avatar_url"`
	Tags              workspace.JSONStringSlice `gorm:"column:tags_json;type:text" json:"tags"`
	RefNote           string                    `gorm:"type:varchar(300);not null;default:''" json:"ref_note"`
	SystemPrompt      string                    `gorm:"type:text;not null" json:"system_prompt"`
	RequiresRef       bool                      `gorm:"not null;default:false" json:"requires_ref"`
	MinRefImages      int                       `gorm:"not null;default:0" json:"min_ref_images"`
	MaxRefImages      int                       `gorm:"not null;default:0" json:"max_ref_images"`
	RequiredSlots     workspace.JSONStringSlice `gorm:"column:required_slots_json;type:text" json:"required_slots"`
	SupportsCameraRec bool                      `gorm:"not null;default:false" json:"supports_camera_rec"`
	SortOrder         int                       `gorm:"not null;default:0;index" json:"sort_order"`
	Enabled           bool                      `gorm:"not null;default:true;index" json:"enabled"`
	CreatedAt         int64                     `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt         int64                     `gorm:"autoUpdateTime" json:"updated_at"`
}

func (PromptExpert) TableName() string { return "mowan_prompt_experts" }

// PromptExpertHistory persists versioned prompt-writing outputs for the right column of the 3-column studio.
type PromptExpertHistory struct {
	ID                 string                    `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID             int                       `gorm:"index;not null" json:"user_id"`
	Kind               string                    `gorm:"type:varchar(16);index;not null" json:"kind"`
	ExpertID           string                    `gorm:"type:varchar(64);not null" json:"expert_id"`
	ExpertName         string                    `gorm:"type:varchar(120);not null" json:"expert_name"`
	ModelName          string                    `gorm:"type:varchar(191);not null" json:"model_name"`
	RoutingStrategy    string                    `gorm:"type:varchar(24);not null;default:'balanced'" json:"routing_strategy"`
	Idea               string                    `gorm:"type:text" json:"idea"`
	GeneratedPrompt    string                    `gorm:"type:text" json:"generated_prompt"`
	RecommendedCameras workspace.JSONStringSlice `gorm:"column:recommended_cameras_json;type:text" json:"recommended_cameras"`
	RefCount           int                       `gorm:"not null;default:0" json:"ref_count"`
	TargetDurationSec  int                       `gorm:"not null;default:0" json:"target_duration_sec"`
	RecommendCamera    bool                      `gorm:"not null;default:false" json:"recommend_camera"`
	QuotaCost          int64                     `gorm:"not null;default:0" json:"quota_cost"`
	CreatedAt          int64                     `gorm:"autoCreateTime;index" json:"created_at"`
}

func (PromptExpertHistory) TableName() string { return "mowan_prompt_expert_history" }

// ClonedVoice tracks dual-slot custom voice clones and their 7-day permanent activation lifecycle (A15).
type ClonedVoice struct {
	ID                 string     `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID             int        `gorm:"index;not null" json:"user_id"`
	Name               string     `gorm:"type:varchar(128);not null" json:"name"`
	Provider           string     `gorm:"type:varchar(32);not null;default:'minimax'" json:"provider"`
	RemoteVoiceID      string     `gorm:"type:varchar(191);not null;default:''" json:"remote_voice_id"`
	SourceAssetID      string     `gorm:"type:varchar(64);not null" json:"source_asset_id"`
	SourceDurationSec  float64    `gorm:"not null;default:0" json:"source_duration_sec"`
	PromptAssetID      string     `gorm:"type:varchar(64);not null;default:''" json:"prompt_asset_id"`
	PromptDurationSec  float64    `gorm:"not null;default:0" json:"prompt_duration_sec"`
	PromptText         string     `gorm:"type:text" json:"prompt_text"`
	HasPromptAudio     bool       `gorm:"not null;default:false" json:"has_prompt_audio"`
	PromptWarningAcked bool       `gorm:"not null;default:false" json:"prompt_warning_acked"`
	Status             string     `gorm:"type:varchar(32);index;not null;default:'pending_activation'" json:"status"`
	CreationQuota      int64      `gorm:"not null;default:0" json:"creation_quota"`
	ActivationQuota    int64      `gorm:"not null;default:0" json:"activation_quota"`
	ActivatedAt        *time.Time `json:"activated_at"`
	ExpiresAt          *time.Time `gorm:"index" json:"expires_at"`
	CreatedAt          int64      `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt          int64      `gorm:"autoUpdateTime" json:"updated_at"`
}

func (ClonedVoice) TableName() string { return "mowan_cloned_voices" }

func init() {
	workspace.RegisterMigration("studios", Migrate)
	workspace.RegisterWorksProvider(listStudioWorks)
	workspace.RegisterWorksDeleter(deleteStudioWorks)
	workspace.RegisterAssetReferenceCounter("studios:tasks_and_voices", countStudioAssetReferences)
}

func countStudioAssetReferences(ctx context.Context, db *gorm.DB, userID int, assetIDs []string, out map[string]*workspace.AssetReferenceSummary) error {
	idSet := make(map[string]struct{}, len(assetIDs))
	orConds := make([]string, 0, len(assetIDs)*2)
	orArgs := make([]any, 0, len(assetIDs)*2)
	for _, id := range assetIDs {
		idSet[id] = struct{}{}
		orConds = append(orConds, "reference_assets_json LIKE ?", "outputs_json LIKE ?")
		orArgs = append(orArgs, "%"+id+"%", "%"+id+"%")
	}

	var tasks []struct {
		ReferenceAssetsJSON string
		OutputsJSON         string
	}
	if len(orConds) > 0 {
		if err := db.WithContext(ctx).Model(&StudioTask{}).
			Select("reference_assets_json, outputs_json").
			Where("user_id = ?", userID).
			Where("("+strings.Join(orConds, " OR ")+")", orArgs...).
			Find(&tasks).Error; err == nil {
			for _, t := range tasks {
				matched := map[string]struct{}{}
				if strings.TrimSpace(t.ReferenceAssetsJSON) != "" {
					var refs []StudioRefAsset
					if common.UnmarshalJsonStr(t.ReferenceAssetsJSON, &refs) == nil {
						for _, r := range refs {
							if _, ok := idSet[r.AssetID]; ok {
								matched[r.AssetID] = struct{}{}
							}
						}
					}
				}
				if strings.TrimSpace(t.OutputsJSON) != "" {
					var outs []StudioTaskOutput
					if common.UnmarshalJsonStr(t.OutputsJSON, &outs) == nil {
						for _, o := range outs {
							if _, ok := idSet[o.AssetID]; ok {
								matched[o.AssetID] = struct{}{}
							}
						}
					}
				}
				for aid := range matched {
					if s, ok := out[aid]; ok {
						s.StudioTasks++
					}
				}
			}
		}
	}

	var voices []struct {
		SourceAssetID string
		PromptAssetID string
	}
	if err := db.WithContext(ctx).Model(&ClonedVoice{}).
		Select("source_asset_id, prompt_asset_id").
		Where("user_id = ? AND status <> ? AND (source_asset_id IN ? OR prompt_asset_id IN ?)", userID, VoiceStatusDeleted, assetIDs, assetIDs).
		Find(&voices).Error; err == nil {
		for _, v := range voices {
			matched := map[string]struct{}{}
			if _, ok := idSet[v.SourceAssetID]; ok {
				matched[v.SourceAssetID] = struct{}{}
			}
			if _, ok := idSet[v.PromptAssetID]; ok {
				matched[v.PromptAssetID] = struct{}{}
			}
			for aid := range matched {
				if s, ok := out[aid]; ok {
					s.ClonedVoices++
				}
			}
		}
	}
	return nil
}

// Migrate idempotently creates/updates all multimodal studio tables across SQLite, MySQL, and PostgreSQL.
func Migrate(db *gorm.DB) error {
	if db == nil {
		return errors.New("studios database unavailable")
	}
	if err := db.AutoMigrate(
		&StudioTask{},
		&PromptExpert{},
		&PromptExpertHistory{},
		&ClonedVoice{},
	); err != nil {
		return fmt.Errorf("migrate studio tables: %w", err)
	}
	if err := seedDefaultPromptExperts(db); err != nil {
		return fmt.Errorf("seed default prompt experts: %w", err)
	}
	return nil
}
