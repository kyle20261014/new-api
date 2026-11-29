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
	"gorm.io/gorm/clause"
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
	SystemPrompt      string                    `gorm:"type:text;not null" json:"system_prompt"`
	RequiresRef       bool                      `gorm:"not null;default:false" json:"requires_ref"`
	MinRefImages      int                       `gorm:"not null;default:0" json:"min_ref_images"`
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

func seedDefaultPromptExperts(db *gorm.DB) error {
	defaults := []PromptExpert{
		// Official Image Experts (A13)
		{
			ID:           "exp_img_commercial_photo",
			Kind:         "image",
			Scope:        "official",
			Name:         "商业摄影大片总监",
			Description:  "擅长写实光影、镜头焦段、景深与质感描述，适合人像、产品与建筑摄影。",
			Category:     "摄影写实",
			SystemPrompt: "You are an elite commercial photography art director. Rewrite the user's idea into a vivid, cohesive image generation prompt specifying subject details, lighting setup, lens focal length, composition, textures, and color grading. Output only the polished prompt.",
			RequiresRef:  false,
			MinRefImages: 0,
			SortOrder:    10,
			Enabled:      true,
		},
		{
			ID:           "exp_img_illustration",
			Kind:         "image",
			Scope:        "official",
			Name:         "插画与二次元概念画师",
			Description:  "擅长风格化插画、角色立绘、笔触质感与氛围构图。",
			Category:     "插画动漫",
			SystemPrompt: "You are a senior concept artist and anime illustrator. Transform the user's concept into a detailed visual prompt covering art style, linework, palette harmony, character pose, environment storytelling, and atmospheric lighting. Output only the polished prompt.",
			RequiresRef:  false,
			MinRefImages: 0,
			SortOrder:    20,
			Enabled:      true,
		},
		{
			ID:           "exp_img_poster_design",
			Kind:         "image",
			Scope:        "official",
			Name:         "品牌视觉与海报设计师",
			Description:  "聚焦版式层次、主视觉焦点、留白与商业海报设计语言。",
			Category:     "设计海报",
			SystemPrompt: "You are a senior brand visual and poster designer. Expand the user's brief into a crisp image generation prompt detailing layout hierarchy, focal typography placement, negative space, surface materials, and modern studio art direction. Output only the polished prompt.",
			RequiresRef:  false,
			MinRefImages: 0,
			SortOrder:    30,
			Enabled:      true,
		},
		{
			ID:            "exp_img_ref_edit",
			Kind:          "image",
			Scope:         "official",
			Name:          "参考图精修与主体迁移专家",
			Description:   "基于已上传参考图保持人物/商品主体一致，精准改背景、光影或风格（需先上传参考图）。",
			Category:      "参考编辑",
			SystemPrompt:  "You are a precision image-to-image editing specialist. Using the user's attached reference image(s), craft a prompt that explicitly preserves subject identity, proportions, and key details while seamlessly applying the requested scene, lighting, or style changes. Output only the polished prompt.",
			RequiresRef:   true,
			MinRefImages:  1,
			RequiredSlots: workspace.JSONStringSlice{"referenceImage"},
			SortOrder:     40,
			Enabled:       true,
		},
		{
			ID:            "exp_img_ecommerce_studio",
			Kind:          "image",
			Scope:         "official",
			Name:          "电商商品场景精拍专家",
			Description:   "基于商品原图生成高级商业场景图与多角度卖点展示（需先上传参考图）。",
			Category:      "电商商品",
			SystemPrompt:  "You are an e-commerce product photography director. Based on the attached product reference image(s), write a photorealistic studio or lifestyle staging prompt preserving product logo, silhouette, and finish while designing complementary props and softbox lighting. Output only the polished prompt.",
			RequiresRef:   true,
			MinRefImages:  1,
			RequiredSlots: workspace.JSONStringSlice{"referenceImage"},
			SortOrder:     50,
			Enabled:       true,
		},

		// Official Video Experts (A14)
		{
			ID:                "exp_vid_cinematic_t2v",
			Kind:              "video",
			Scope:             "official",
			Name:              "电影级文生视频导演",
			Description:       "将创意拆解为节奏清晰的主体动作、环境动态、镜头语言与光影氛围。",
			Category:          "电影叙事",
			SystemPrompt:      "You are a film director crafting prompts for AI video generation. Structure the prompt with clear subject motion, scene atmosphere, pacing matched to the target duration, lighting continuity, and optional camera choreography. Output the polished video prompt.",
			RequiresRef:       false,
			MinRefImages:      0,
			SupportsCameraRec: true,
			SortOrder:         10,
			Enabled:           true,
		},
		{
			ID:                "exp_vid_ad_choreographer",
			Kind:              "video",
			Scope:             "official",
			Name:              "商业广告与运镜编导",
			Description:       "擅长节奏紧凑的商业短片与精准运镜调度，支持自动推荐运镜组合。",
			Category:          "商业广告",
			SystemPrompt:      "You are a commercial video director specializing in high-impact product and lifestyle spots. Write a concise, dynamic video prompt with crisp motion beats, premium lighting, and cinematic camera movement suited to the requested duration.",
			RequiresRef:       false,
			MinRefImages:      0,
			SupportsCameraRec: true,
			SortOrder:         20,
			Enabled:           true,
		},
		{
			ID:                "exp_vid_i2v_motion",
			Kind:              "video",
			Scope:             "official",
			Name:              "图生视频动态活化专家",
			Description:       "根据已上传参考图/首帧设计自然连贯的微动作、物理反馈与运镜（需先上传图片）。",
			Category:          "图生视频",
			SystemPrompt:      "You are an image-to-video animation director. Starting from the attached reference image, describe natural, physically coherent motion for the subject, subtle environmental dynamics (wind, light reflections, hair/fabric), and smooth camera motion without contradicting the original framing.",
			RequiresRef:       true,
			MinRefImages:      1,
			RequiredSlots:     workspace.JSONStringSlice{"referenceImage"},
			SupportsCameraRec: true,
			SortOrder:         30,
			Enabled:           true,
		},
		{
			ID:                "exp_vid_first_last",
			Kind:              "video",
			Scope:             "official",
			Name:              "首尾帧转场导演",
			Description:       "专为首尾帧工作流设计，规划从首帧自然过渡到尾帧的动作与镜头轨迹（需首帧和尾帧 2 张图）。",
			Category:          "首尾帧转场",
			SystemPrompt:      "You are a transition director for first-and-last-frame video generation. Choreograph a smooth, physically plausible visual progression connecting the first frame to the last frame within the target duration, detailing intermediate subject motion and continuous camera movement.",
			RequiresRef:       true,
			MinRefImages:      2,
			RequiredSlots:     workspace.JSONStringSlice{"firstFrame", "lastFrame"},
			SupportsCameraRec: true,
			SortOrder:         40,
			Enabled:           true,
		},
		{
			ID:                "exp_vid_omni_ref",
			Kind:              "video",
			Scope:             "official",
			Name:              "多模态全能参考编剧",
			Description:       "融合参考图、参考视频动作与参考音频节奏编写分镜提示词（需至少 1 项参考素材）。",
			Category:          "全能参考",
			SystemPrompt:      "You are a multimodal video director. Synthesize the user's attached reference images, videos, and/or audio into a unified scene prompt specifying character consistency, action timing, sound-synced rhythm, and camera direction.",
			RequiresRef:       true,
			MinRefImages:      1,
			RequiredSlots:     workspace.JSONStringSlice{"referenceImage"},
			SupportsCameraRec: true,
			SortOrder:         50,
			Enabled:           true,
		},
	}

	for i := range defaults {
		if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&defaults[i]).Error; err != nil {
			return err
		}
	}
	return nil
}
