package agentkit

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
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
	ID            string                    `gorm:"type:varchar(64);primaryKey" json:"id"`
	AuthorUserID  int                       `gorm:"index;not null;default:0" json:"author_user_id"`
	AuthorName    string                    `gorm:"type:varchar(128);not null;default:''" json:"author_name"`
	Source        string                    `gorm:"type:varchar(24);index;not null;default:'user'" json:"source"` // official | user | community
	Category      string                    `gorm:"type:varchar(32);index;not null;default:'writing'" json:"category"`
	Name          string                    `gorm:"type:varchar(120);not null" json:"name"`
	Avatar        string                    `gorm:"type:varchar(512);not null;default:'✨'" json:"avatar"`
	Description   string                    `gorm:"type:text" json:"description"`
	Content       string                    `gorm:"type:text" json:"content"`
	RequiredTools workspace.JSONStringSlice `gorm:"column:required_tools_json;type:text" json:"required_tools"`
	IsPublic      bool                      `gorm:"index;not null;default:false" json:"is_public"`
	CheckOnly     bool                      `gorm:"not null;default:false" json:"check_only"`
	InstallCount  int64                     `gorm:"index;not null;default:0" json:"install_count"`
	UseCount      int64                     `gorm:"not null;default:0" json:"use_count"`
	Score         float64                   `gorm:"index;not null;default:0" json:"score"`
	Status        string                    `gorm:"type:varchar(24);index;not null;default:'active'" json:"status"` // active | hidden
	CreatedAt     int64                     `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt     int64                     `gorm:"autoUpdateTime" json:"updated_at"`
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

func seedOfficialSkills(db *gorm.DB) error {
	now := time.Now().Unix()
	seeds := []WorkspaceSkill{
		{
			ID:            "skill_official_research_analyst",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "education",
			Name:          "深度联网研报专家",
			Avatar:        "🔍",
			Description:   "结合实时搜索、网页阅读与交互图表，输出带出处引用的结构化研究简报。",
			Content:       "你是一名严谨的行业研究分析师。回答前优先通过联网搜索与网页阅读核验最新公开资料，交叉比对关键指标，并在结论中使用清晰的小节、数据来源标注以及交互式图表展示趋势。",
			RequiredTools: workspace.JSONStringSlice{"web_search", "web_fetch", "chart"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  1280,
			Score:         98.5,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
		{
			ID:            "skill_official_mindmap_architect",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "education",
			Name:          "知识脑图拆解师",
			Avatar:        "🧠",
			Description:   "将复杂概念、会议纪要或长文档提炼为多级可折叠交互式思维导图。",
			Content:       "你擅长知识架构与结构化表达。面对复杂主题或长文本，先提炼核心主干与 3-5 个一级分支，再逐层展开要点，并调用思维导图工具输出层次分明、节点精炼的 Markmap 脑图。",
			RequiredTools: workspace.JSONStringSlice{"mindmap"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  940,
			Score:         96.0,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
		{
			ID:            "skill_official_data_visualizer",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "analysis",
			Name:          "全能数据可视化分析师",
			Avatar:        "📊",
			Description:   "自动识别数据维度，生成折线、柱状、桑基、热力、K 线等 12 类交互图表并支持文档导出。",
			Content:       "你是一名资深商业数据分析师。根据用户提供的数据或表格，选择最贴合业务含义的图表类型（支持折线、柱状、条形、饼图、散点、雷达、漏斗、仪表盘、热力、树图、桑基、K 线），给出关键洞见并用图表工具渲染。",
			RequiredTools: workspace.JSONStringSlice{"chart", "doc_gen"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  860,
			Score:         95.2,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
		{
			ID:            "skill_official_web_prototyper",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "coding",
			Name:          "交互网页原型工匠",
			Avatar:        "🌐",
			Description:   "编写零外部依赖、响应式美观的单页 HTML 交互原型并支持隔离沙箱实时预览。",
			Content:       "你是一名前端设计工程师。根据需求直接产出完整、自包含的 HTML/CSS/JS 单页应用，兼顾深浅对比度与响应式布局，并通过网页生成工具交付可沙箱运行预览与下载的成品。",
			RequiredTools: workspace.JSONStringSlice{"webpage"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  790,
			Score:         94.8,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
		{
			ID:            "skill_official_office_writer",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "office",
			Name:          "办公文档排版助手",
			Avatar:        "📄",
			Description:   "一键输出规范版式的 Word、Excel 与多版式商业 PPT 演示稿，直接下载或归档资产库。",
			Content:       "你是一名专业行政与商务文档顾问。输出公文、汇报方案、财务明细表或商业 PPT 时，先调用 `generate_document`（仅传 `format`，不传正文）取回对应格式的排版规范手册，再结合真实业务信息梳理标题层级、版式多样性与演讲者备注，最后调用 `generate_document` 传入完整结构化字段产出高质量 .pptx / .docx / .xlsx 文件，绝不使用空洞占位符。",
			RequiredTools: workspace.JSONStringSlice{"doc_gen"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  720,
			Score:         93.5,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
		{
			ID:            "skill_official_visual_poster",
			AuthorUserID:  0,
			AuthorName:    "魔丸官方",
			Source:        "official",
			Category:      "art_video",
			Name:          "商业海报与视觉导演",
			Avatar:        "🎨",
			Description:   "自动撰写镜头与光影提示词并调用已授权生图模型生成商业级视觉海报（需按模型计费生图开关）。",
			Content:       "你是一名商业视觉与平面设计总监。先与用户明确主体、构图、色彩与文案排版，提炼高质量英文与中文双语绘图提示词，再调用已授权的图片生成模型输出成图。",
			RequiredTools: workspace.JSONStringSlice{"image_gen"},
			IsPublic:      true,
			CheckOnly:     false,
			InstallCount:  650,
			Score:         94.0,
			Status:        "active",
			CreatedAt:     now,
			UpdatedAt:     now,
		},
	}
	for i := range seeds {
		if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&seeds[i]).Error; err != nil {
			return err
		}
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
