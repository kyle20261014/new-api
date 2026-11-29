package workspace

import (
	"database/sql/driver"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// JSONAnyMap stores an arbitrary JSON object as a string (PG simple-protocol safe).
type JSONAnyMap map[string]any

func (m *JSONAnyMap) Scan(val any) error {
	raw, err := scanJSONBytes(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*m = JSONAnyMap{}
		return nil
	}
	var parsed map[string]any
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = map[string]any{}
	}
	*m = JSONAnyMap(parsed)
	return nil
}

func (m JSONAnyMap) Value() (driver.Value, error) {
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

// MessageAttachmentRef captures an asset reference attached to a chat message.
type MessageAttachmentRef struct {
	AssetID     string `json:"asset_id"`
	Kind        string `json:"kind"` // image | audio | video | document | text
	SemanticTag string `json:"semantic_tag,omitempty"`
	Name        string `json:"name"`
	MimeType    string `json:"mime_type"`
	FileExt     string `json:"file_ext,omitempty"`
	SizeBytes   int64  `json:"size_bytes"`
	URL         string `json:"url"`
}

// JSONAssetRefSlice stores a JSON array of MessageAttachmentRef as a string (PG-safe).
type JSONAssetRefSlice []MessageAttachmentRef

func (s *JSONAssetRefSlice) Scan(val any) error {
	raw, err := scanJSONBytes(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*s = JSONAssetRefSlice{}
		return nil
	}
	var parsed []MessageAttachmentRef
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = []MessageAttachmentRef{}
	}
	*s = JSONAssetRefSlice(parsed)
	return nil
}

func (s JSONAssetRefSlice) Value() (driver.Value, error) {
	items := []MessageAttachmentRef(s)
	if items == nil {
		items = []MessageAttachmentRef{}
	}
	encoded, err := common.Marshal(items)
	if err != nil {
		return nil, err
	}
	return string(encoded), nil
}

// WorkspaceAsset stores unified user media/document/text assets (A5).
// File attachments expire after 30 days unless locked; text assets are permanent (ExpiresAt == nil).
type WorkspaceAsset struct {
	ID            string     `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID        int        `gorm:"index;not null" json:"user_id"`
	Kind          string     `gorm:"type:varchar(24);index;not null" json:"kind"` // image | audio | video | document | text
	SemanticTag   string     `gorm:"type:varchar(24);index;not null;default:''" json:"semantic_tag"`
	Name          string     `gorm:"type:varchar(191);not null" json:"name"`
	Description   string     `gorm:"type:text" json:"description"`
	TextContent   string     `gorm:"type:text" json:"text_content,omitempty"`
	MimeType      string     `gorm:"type:varchar(128);not null;default:''" json:"mime_type"`
	FileExt       string     `gorm:"type:varchar(32);not null;default:''" json:"file_ext"`
	SizeBytes     int64      `gorm:"not null;default:0" json:"size_bytes"`
	StorageDriver string     `gorm:"type:varchar(24);not null;default:''" json:"storage_driver"`
	StorageKey    string     `gorm:"type:varchar(512);not null;default:''" json:"-"`
	SHA256        string     `gorm:"type:varchar(64);not null;default:''" json:"sha256,omitempty"`
	Meta          JSONAnyMap `gorm:"column:meta_json;type:text" json:"meta"`
	Pinned        bool       `gorm:"not null;default:false" json:"pinned"`
	Locked        bool       `gorm:"not null;default:false" json:"locked"`
	ExpiresAt     *time.Time `gorm:"index" json:"expires_at"`
	CreatedAt     int64      `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt     int64      `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceAsset) TableName() string { return "mowan_workspace_assets" }

// WorkspaceConversation represents a cloud-persisted chat conversation (A6/A8).
type WorkspaceConversation struct {
	ID              string     `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID          int        `gorm:"index;not null" json:"user_id"`
	ModelName       string     `gorm:"type:varchar(191);index;not null" json:"model_name"`
	Title           string     `gorm:"type:varchar(255);not null;default:''" json:"title"`
	Pinned          bool       `gorm:"not null;default:false;index" json:"pinned"`
	SystemPrompt    string     `gorm:"type:text" json:"system_prompt"`
	SpeedTier       string     `gorm:"type:varchar(64);not null;default:''" json:"speed_tier"`
	RoutingStrategy string     `gorm:"type:varchar(32);not null;default:''" json:"routing_strategy"`
	ChannelID       int        `gorm:"not null;default:0" json:"channel_id"`
	Meta            JSONAnyMap `gorm:"column:meta_json;type:text" json:"meta"`
	LastMessageAt   int64      `gorm:"index;not null;default:0" json:"last_message_at"`
	CreatedAt       int64      `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt       int64      `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceConversation) TableName() string { return "mowan_conversations" }

// WorkspaceMessage stores individual messages inside a cloud conversation (A6/A7/A8).
// ClientMessageID is a nullable pointer with a composite unique index so SQLite/MySQL/PG
// allow multiple NULLs while strictly enforcing per-(conversation_id, user_id) idempotency.
type WorkspaceMessage struct {
	ID               string            `gorm:"type:varchar(64);primaryKey" json:"id"`
	ConversationID   string            `gorm:"type:varchar(64);index;uniqueIndex:idx_mowan_msg_idem,priority:1;not null" json:"conversation_id"`
	UserID           int               `gorm:"index;uniqueIndex:idx_mowan_msg_idem,priority:2;not null" json:"user_id"`
	TurnIndex        int               `gorm:"index;not null;default:0" json:"turn_index"`
	Role             string            `gorm:"type:varchar(24);not null" json:"role"` // user | assistant | system
	Status           string            `gorm:"type:varchar(24);not null;default:'complete'" json:"status"`
	ClientMessageID  *string           `gorm:"type:varchar(128);uniqueIndex:idx_mowan_msg_idem,priority:3" json:"client_message_id,omitempty"`
	OriginMessageID  string            `gorm:"type:varchar(64);index;not null;default:''" json:"origin_message_id"`
	Content          string            `gorm:"type:text" json:"content"`
	ReasoningContent string            `gorm:"type:text" json:"reasoning_content"`
	Attachments      JSONAssetRefSlice `gorm:"column:attachments_json;type:text" json:"attachments"`
	Meta             JSONAnyMap        `gorm:"column:meta_json;type:text" json:"meta"`
	PromptTokens     int               `gorm:"not null;default:0" json:"prompt_tokens"`
	CompletionTokens int               `gorm:"not null;default:0" json:"completion_tokens"`
	ReasoningTokens  int               `gorm:"not null;default:0" json:"reasoning_tokens"`
	TotalTokens      int               `gorm:"not null;default:0" json:"total_tokens"`
	QuotaCost        int64             `gorm:"not null;default:0" json:"quota_cost"`
	ChannelID        int               `gorm:"not null;default:0" json:"channel_id"`
	ChannelName      string            `gorm:"type:varchar(191);not null;default:''" json:"channel_name"`
	ModelName        string            `gorm:"type:varchar(191);not null;default:''" json:"model_name"`
	LatencyMS        int64             `gorm:"not null;default:0" json:"latency_ms"`
	CreatedAt        int64             `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt        int64             `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceMessage) TableName() string { return "mowan_messages" }

// WorkspaceGeneration tracks execution telemetry & billing attribution per generation attempt.
type WorkspaceGeneration struct {
	ID               string `gorm:"type:varchar(64);primaryKey" json:"id"`
	ConversationID   string `gorm:"type:varchar(64);index;not null" json:"conversation_id"`
	MessageID        string `gorm:"type:varchar(64);index;not null" json:"message_id"`
	UserID           int    `gorm:"index;not null" json:"user_id"`
	ModelName        string `gorm:"type:varchar(191);not null" json:"model_name"`
	ChannelID        int    `gorm:"not null;default:0" json:"channel_id"`
	Strategy         string `gorm:"type:varchar(32);not null;default:''" json:"strategy"`
	Status           string `gorm:"type:varchar(24);not null;default:'pending'" json:"status"`
	PromptTokens     int    `gorm:"not null;default:0" json:"prompt_tokens"`
	CompletionTokens int    `gorm:"not null;default:0" json:"completion_tokens"`
	TotalTokens      int    `gorm:"not null;default:0" json:"total_tokens"`
	QuotaCost        int64  `gorm:"not null;default:0" json:"quota_cost"`
	ErrorMessage     string `gorm:"type:text" json:"error_message"`
	StartedAt        int64  `gorm:"not null;default:0" json:"started_at"`
	FinishedAt       int64  `gorm:"not null;default:0" json:"finished_at"`
}

func (WorkspaceGeneration) TableName() string { return "mowan_generations" }

// WorkspaceQRUploadSession stores short-lived (10-minute) single-use mobile QR upload tokens (W-53).
// Stored in the shared database so single-instance and multi-instance deployments enforce
// identical TTL expiration and atomic anti-replay semantics across SQLite/MySQL/PostgreSQL.
type WorkspaceQRUploadSession struct {
	Token            string          `gorm:"type:varchar(96);primaryKey" json:"token"`
	UserID           int             `gorm:"index;not null" json:"user_id"`
	Status           string          `gorm:"type:varchar(24);index;not null;default:'pending'" json:"status"` // pending | processing | uploaded | expired
	AcceptKinds      JSONStringSlice `gorm:"column:accept_kinds_json;type:text" json:"accept_kinds"`
	MaxCount         int             `gorm:"not null;default:10" json:"max_count"`
	UploadedAssetIDs JSONStringSlice `gorm:"column:uploaded_asset_ids_json;type:text" json:"uploaded_asset_ids"`
	ExpiresAt        int64           `gorm:"index;not null" json:"expires_at"`
	UploadedAt       int64           `gorm:"not null;default:0" json:"uploaded_at"`
	CreatedAt        int64           `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt        int64           `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceQRUploadSession) TableName() string { return "mowan_workspace_qr_sessions" }

func migrateChatAndAssets(db *gorm.DB) error {
	if err := db.AutoMigrate(
		&WorkspaceAsset{},
		&WorkspaceConversation{},
		&WorkspaceMessage{},
		&WorkspaceGeneration{},
		&WorkspaceQRUploadSession{},
	); err != nil {
		return fmt.Errorf("migrate chat and asset tables: %w", err)
	}
	return nil
}

func init() {
	RegisterMigration("cloud-chat-and-assets", migrateChatAndAssets)
}
