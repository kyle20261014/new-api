package agentkit

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"gorm.io/gorm"
)

// ============================================================================
// Database Models (All mowan_* prefixed; SQLite / MySQL >=5.7.8 / PG >=9.6)
// ============================================================================

// UserAdvancedSettings persists all 29 workspace chat agent settings (A16).
type UserAdvancedSettings struct {
	UserID int `gorm:"primaryKey;autoIncrement:false" json:"user_id"`

	// Smart Tools (15 items)
	// NOTE: bool fields intentionally omit `default:true` so GORM never drops explicit `false` on INSERT across SQLite/MySQL/PostgreSQL.
	WebSearch          bool `gorm:"not null" json:"web_search"`
	MaxSearchCount     int  `gorm:"not null;default:20" json:"max_search_count"`
	WebFetch           bool `gorm:"not null" json:"web_fetch"`
	CarryHistory       bool `gorm:"not null" json:"carry_history"`
	HistoryTurns       int  `gorm:"not null;default:0" json:"history_turns"` // 0 = auto, 1..50
	HistoryRecall      bool `gorm:"not null" json:"history_recall"`
	LongTermMemory     bool `gorm:"not null" json:"long_term_memory"`
	AutoRecall         bool `gorm:"not null" json:"auto_recall"`
	CrossChatRecall    bool `gorm:"not null" json:"cross_chat_recall"`
	MemoryBgTidy       bool `gorm:"not null" json:"memory_bg_tidy"`
	SmartContextOpt    bool `gorm:"not null" json:"smart_context_opt"`
	DocChunkThreshold  int  `gorm:"not null;default:100000" json:"doc_chunk_threshold"`
	ToolChunkThreshold int  `gorm:"not null;default:50000" json:"tool_chunk_threshold"`
	DocAutoSummary     bool `gorm:"not null" json:"doc_auto_summary"`
	DeepResearch       bool `gorm:"not null" json:"deep_research"`

	// AI Generation (11 items)
	ImageGen       bool                      `gorm:"not null" json:"image_gen"`
	MaxImageGen    int                       `gorm:"not null;default:10" json:"max_image_gen"`
	ImageGenModels workspace.JSONStringSlice `gorm:"column:image_gen_models_json;type:text" json:"image_gen_models"`
	VideoGen       bool                      `gorm:"not null" json:"video_gen"`
	MaxVideoGen    int                       `gorm:"not null;default:1" json:"max_video_gen"`
	VideoGenModels workspace.JSONStringSlice `gorm:"column:video_gen_models_json;type:text" json:"video_gen_models"`
	AudioGen       bool                      `gorm:"not null" json:"audio_gen"`
	MaxAudioGen    int                       `gorm:"not null;default:1" json:"max_audio_gen"`
	AudioGenModels workspace.JSONStringSlice `gorm:"column:audio_gen_models_json;type:text" json:"audio_gen_models"`
	DocGen         bool                      `gorm:"not null" json:"doc_gen"`
	MediaProcess   bool                      `gorm:"not null" json:"media_process"`
	Mindmap        bool                      `gorm:"not null" json:"mindmap"`
	Chart          bool                      `gorm:"not null" json:"chart"`
	Webpage        bool                      `gorm:"not null" json:"webpage"`

	// Consumption & Stability Control (4 items)
	MaxToolLoops    int   `gorm:"not null;default:30" json:"max_tool_loops"`
	MaxSubmitTokens int   `gorm:"not null;default:500000" json:"max_submit_tokens"`
	TaskTokenBudget int   `gorm:"not null;default:1000000" json:"task_token_budget"`
	FailoverRetries int   `gorm:"not null;default:-1" json:"failover_retries"` // -1 = follow admin default, 0..5 = custom retries
	UpdatedAt       int64 `gorm:"autoUpdateTime" json:"updated_at"`
}

func (UserAdvancedSettings) TableName() string { return "mowan_user_advanced_settings" }

// MemoryChunk stores externalized chunks for all 4 smart-context targets
// (document, pasted_text, history, tool_result) with little-endian float32
// binary embeddings in BLOB/BYTEA for zero-external-vector-DB 3-DB retrieval (A17).
type MemoryChunk struct {
	ID             string               `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID         int                  `gorm:"index;not null" json:"user_id"`
	ConversationID string               `gorm:"type:varchar(64);index;not null" json:"conversation_id"`
	SourceType     string               `gorm:"type:varchar(32);index;not null" json:"source_type"` // document | pasted_text | history | tool_result
	SourceID       string               `gorm:"type:varchar(128);index;not null;default:''" json:"source_id"`
	SourceTitle    string               `gorm:"type:varchar(255);not null;default:''" json:"source_title"`
	ChunkIndex     int                  `gorm:"not null;default:0;index" json:"chunk_index"`
	Heading        string               `gorm:"type:varchar(255);not null;default:''" json:"heading"`
	Content        string               `gorm:"type:text" json:"content"`
	TokenCount     int                  `gorm:"not null;default:0" json:"token_count"`
	EmbeddingBlob  []byte               `gorm:"column:embedding_blob" json:"-"`
	EmbeddingModel string               `gorm:"type:varchar(128);not null;default:''" json:"embedding_model,omitempty"`
	Meta           workspace.JSONAnyMap `gorm:"column:meta_json;type:text" json:"meta"`
	CreatedAt      int64                `gorm:"autoCreateTime;index" json:"created_at"`
}

func (MemoryChunk) TableName() string { return "mowan_memory_chunks" }

// DocumentSummaryCache permanently caches once-billed large document summaries and
// structural outlines per (user_id, asset_id) (A17).
type DocumentSummaryCache struct {
	ID          string `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID      int    `gorm:"index;uniqueIndex:idx_mowan_doc_sum_user_asset,priority:1;not null" json:"user_id"`
	AssetID     string `gorm:"type:varchar(64);uniqueIndex:idx_mowan_doc_sum_user_asset,priority:2;not null" json:"asset_id"`
	ModelName   string `gorm:"type:varchar(191);not null;default:''" json:"model_name"`
	Summary     string `gorm:"type:text" json:"summary"`
	OutlineJSON string `gorm:"column:outline_json;type:text" json:"outline_json"`
	TotalTokens int    `gorm:"not null;default:0" json:"total_tokens"`
	CreatedAt   int64  `gorm:"autoCreateTime" json:"created_at"`
}

func (DocumentSummaryCache) TableName() string { return "mowan_doc_summary_cache" }

// UserMemory stores persistent user long-term memory facts with source tracking,
// user-edit protection, optional attached image, embedding blob, and soft-delete for
// incremental tidy rollback (A18).
type UserMemory struct {
	ID             string     `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID         int        `gorm:"index;not null" json:"user_id"`
	Category       string     `gorm:"type:varchar(64);index;not null;default:'general'" json:"category"`
	Content        string     `gorm:"type:text" json:"content"`
	ImageAssetID   string     `gorm:"type:varchar(64);not null;default:''" json:"image_asset_id,omitempty"`
	ImageURL       string     `gorm:"type:varchar(512);not null;default:''" json:"image_url,omitempty"`
	Source         string     `gorm:"type:varchar(24);index;not null;default:'manual'" json:"source"` // manual | interview | auto
	UserEdited     bool       `gorm:"not null;default:false" json:"user_edited"`
	EmbeddingBlob  []byte     `gorm:"column:embedding_blob" json:"-"`
	EmbeddingModel string     `gorm:"type:varchar(128);not null;default:''" json:"-"`
	DeletedAt      *time.Time `gorm:"index" json:"deleted_at,omitempty"`
	CreatedAt      int64      `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt      int64      `gorm:"autoUpdateTime" json:"updated_at"`
}

func (UserMemory) TableName() string { return "mowan_user_memories" }

// MemoryTidyLog records manual and weekly memory tidy executions (A18).
type MemoryTidyLog struct {
	ID           string `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID       int    `gorm:"index;not null" json:"user_id"`
	Trigger      string `gorm:"type:varchar(24);not null;default:'manual'" json:"trigger"` // manual | weekly
	Status       string `gorm:"type:varchar(24);index;not null" json:"status"`             // succeeded | no_change | failed | rolled_back
	BeforeCount  int    `gorm:"not null;default:0" json:"before_count"`
	AfterCount   int    `gorm:"not null;default:0" json:"after_count"`
	Summary      string `gorm:"type:text" json:"summary"`
	ErrorMessage string `gorm:"type:text" json:"error_message,omitempty"`
	RolledBackAt *int64 `json:"rolled_back_at,omitempty"`
	CreatedAt    int64  `gorm:"autoCreateTime;index" json:"created_at"`
}

func (MemoryTidyLog) TableName() string { return "mowan_memory_tidy_logs" }

// MemoryTidySnapshot stores per-item before/after diffs for a single tidy run so
// incremental rollback restores ONLY items touched by that run while preserving
// any memories added afterwards (A18).
type MemoryTidySnapshot struct {
	ID               int64  `gorm:"primaryKey;autoIncrement" json:"id"`
	LogID            string `gorm:"type:varchar(64);index;not null" json:"log_id"`
	UserID           int    `gorm:"index;not null" json:"user_id"`
	MemoryID         string `gorm:"type:varchar(64);index;not null" json:"memory_id"`
	Action           string `gorm:"type:varchar(24);not null" json:"action"` // updated | deleted | created
	BeforeCategory   string `gorm:"type:varchar(64);not null;default:''" json:"before_category"`
	BeforeContent    string `gorm:"type:text" json:"before_content"`
	BeforeSource     string `gorm:"type:varchar(24);not null;default:''" json:"before_source"`
	BeforeUserEdited bool   `gorm:"not null;default:false" json:"before_user_edited"`
	AfterCategory    string `gorm:"type:varchar(64);not null;default:''" json:"after_category"`
	AfterContent     string `gorm:"type:text" json:"after_content"`
	CreatedAt        int64  `gorm:"autoCreateTime" json:"created_at"`
}

func (MemoryTidySnapshot) TableName() string { return "mowan_memory_tidy_snapshots" }

// WorkspaceSkill represents official, personal, and community-shared skills (A19).
type WorkspaceSkill struct {
	ID                string                    `gorm:"type:varchar(64);primaryKey" json:"id"`
	AuthorUserID      int                       `gorm:"index;not null;default:0" json:"author_user_id"`
	AuthorName        string                    `gorm:"type:varchar(128);not null;default:''" json:"author_name"`
	AuthorAvatar      string                    `gorm:"type:varchar(512);not null;default:''" json:"author_avatar"`
	Source            string                    `gorm:"type:varchar(24);index;not null;default:'user'" json:"source"` // official | user | community
	Category          string                    `gorm:"type:varchar(32);index;not null;default:'writing'" json:"category"`
	Name              string                    `gorm:"type:varchar(120);not null" json:"name"`
	Avatar            string                    `gorm:"type:varchar(512);not null;default:'✨'" json:"avatar"`
	Description       string                    `gorm:"type:text" json:"description"`
	Content           string                    `gorm:"type:text" json:"content"`
	RequiredTools     workspace.JSONStringSlice `gorm:"column:required_tools_json;type:text" json:"required_tools"`
	IsPublic          bool                      `gorm:"index;not null;default:false" json:"is_public"`
	CheckOnly         bool                      `gorm:"not null;default:false" json:"check_only"`
	RecommendResident bool                      `gorm:"not null;default:false" json:"recommend_resident"`
	InstallCount      int64                     `gorm:"index;not null;default:0" json:"install_count"`
	UseCount          int64                     `gorm:"not null;default:0" json:"use_count"`
	Score             float64                   `gorm:"index;not null;default:0" json:"score"`
	Status            string                    `gorm:"type:varchar(24);index;not null;default:'active'" json:"status"` // active | hidden
	CreatedAt         int64                     `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt         int64                     `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceSkill) TableName() string { return "mowan_skills" }

// UserSkillBinding tracks a user's instant resident (max 1) and on-demand (max 30) skills (A19).
type UserSkillBinding struct {
	UserID    int    `gorm:"primaryKey;autoIncrement:false" json:"user_id"`
	SkillID   string `gorm:"type:varchar(64);primaryKey;index" json:"skill_id"`
	Mode      string `gorm:"type:varchar(24);not null;default:'on_demand'" json:"mode"` // resident | on_demand
	CreatedAt int64  `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt int64  `gorm:"autoUpdateTime" json:"updated_at"`
}

func (UserSkillBinding) TableName() string { return "mowan_user_skills" }

// SkillReport tracks community abuse reports moderated by workspace admins (A19).
type SkillReport struct {
	ID             int64  `gorm:"primaryKey;autoIncrement" json:"id"`
	SkillID        string `gorm:"type:varchar(64);index;not null" json:"skill_id"`
	ReporterUserID int    `gorm:"index;not null" json:"reporter_user_id"`
	Reason         string `gorm:"type:varchar(64);not null" json:"reason"`
	Detail         string `gorm:"type:text" json:"detail"`
	Status         string `gorm:"type:varchar(24);index;not null;default:'pending'" json:"status"` // pending | resolved | dismissed
	AdminNote      string `gorm:"type:text" json:"admin_note"`
	ReviewedBy     int    `gorm:"not null;default:0" json:"reviewed_by"`
	ReviewedAt     int64  `gorm:"not null;default:0" json:"reviewed_at"`
	CreatedAt      int64  `gorm:"autoCreateTime;index" json:"created_at"`
}

func (SkillReport) TableName() string { return "mowan_skill_reports" }

// AgentCheckpoint backs cloudwego/eino compose.CheckPointStore across restarts (A16).
type AgentCheckpoint struct {
	ID        string `gorm:"type:varchar(128);primaryKey" json:"id"`
	Data      []byte `gorm:"column:data_blob" json:"-"`
	UpdatedAt int64  `gorm:"autoUpdateTime;index" json:"updated_at"`
}

func (AgentCheckpoint) TableName() string { return "mowan_agent_checkpoints" }

// Migrate runs idempotent schema migrations and seeds curated Official skills.
func Migrate(db *gorm.DB) error {
	if db == nil {
		return errors.New("agentkit database unavailable")
	}
	if err := db.AutoMigrate(
		&UserAdvancedSettings{},
		&MemoryChunk{},
		&DocumentSummaryCache{},
		&UserMemory{},
		&MemoryTidyLog{},
		&MemoryTidySnapshot{},
		&WorkspaceSkill{},
		&UserSkillBinding{},
		&SkillReport{},
		&AgentCheckpoint{},
	); err != nil {
		return fmt.Errorf("migrate agentkit tables: %w", err)
	}
	if err := seedOfficialSkills(db); err != nil {
		return fmt.Errorf("seed official skills: %w", err)
	}
	return nil
}

func init() {
	workspace.RegisterMigration("agentkit", Migrate)
	workspace.RegisterAssetReferenceCounter("agentkit:memories", func(ctx context.Context, db *gorm.DB, userID int, assetIDs []string, out map[string]*workspace.AssetReferenceSummary) error {
		var rows []struct {
			ImageAssetID string
			Cnt          int64
		}
		if err := db.WithContext(ctx).Model(&UserMemory{}).
			Select("image_asset_id, count(*) as cnt").
			Where("user_id = ? AND deleted_at IS NULL AND image_asset_id IN ?", userID, assetIDs).
			Group("image_asset_id").
			Scan(&rows).Error; err != nil {
			return err
		}
		for _, r := range rows {
			if s, ok := out[r.ImageAssetID]; ok {
				s.Memories += r.Cnt
			}
		}
		return nil
	})
}
