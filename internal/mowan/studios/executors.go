package studios

import (
	"context"
	"sync"

	"github.com/QuantumNous/new-api/internal/mowan/workspace"
)

// ImageSubmitRequest is the normalized payload passed from studios -> controller gateway bridge.
type ImageSubmitRequest struct {
	UserID          int
	ModelName       string
	Prompt          string
	Count           int
	Ratio           string
	Resolution      string
	Size            string
	Quality         string
	Complexity      string
	Transparent     bool
	OutputFormat    string
	Mode            string
	Version         string
	WebSearch       bool
	Thinking        string
	MJStyle         string
	MJQuality       string
	MJStylize       int
	MJChaos         int
	ReferenceAssets []StudioRefAsset
	ExtraParams     map[string]any
	Routing         *workspace.ResolvedUserRouting
}

// StudioExecutionResult captures the synchronous or async outcome from the gateway relay/task layer.
type StudioExecutionResult struct {
	GatewayTaskID     string
	GatewayBilled     bool
	Protocol          string
	Status            string // queued | running | succeeded | failed
	Progress          int
	ChannelID         int
	ChannelName       string
	PreDeductedQuota  int64
	SettledQuota      int64
	ActualDurationSec int
	Outputs           []StudioTaskOutput
	UpstreamError     string
}

// VideoSubmitRequest is the normalized payload passed from studios -> controller gateway video bridge.
type VideoSubmitRequest struct {
	UserID              int
	ModelName           string
	Flow                string
	Prompt              string
	DurationSec         int // -1 when SmartDuration is true
	SmartDuration       bool
	SmartDurationMaxSec int
	AspectRatio         string
	Resolution          string
	Count               int
	Version             string
	Cameras             []string
	ReferenceAssets     []StudioRefAsset
	ReferenceLink       string
	ExtraParams         map[string]any
	Routing             *workspace.ResolvedUserRouting
}

// VideoRemixRequest bridges to /v1/videos/:video_id/remix.
type VideoRemixRequest struct {
	UserID        int
	ModelName     string
	OriginVideoID string
	Prompt        string
	Routing       *workspace.ResolvedUserRouting
}

// AudioMusicSubmitRequest is the normalized payload for Suno / Hailuo Music 2.5/2.5+.
type AudioMusicSubmitRequest struct {
	UserID      int
	ModelName   string
	Mode        string // song | instrumental
	Title       string
	Lyrics      string
	Style       string
	Version     string
	VocalGender string
	SampleRate  int
	Bitrate     int
	Count       int
	ExtraParams map[string]any
	Routing     *workspace.ResolvedUserRouting
}

// AudioTTSSubmitRequest is the normalized payload for gateway /v1/audio/speech TTS.
type AudioTTSSubmitRequest struct {
	UserID        int
	ModelName     string
	Text          string
	VoiceID       string
	ClonedVoiceID string
	RemoteVoiceID string
	Speed         float64
	Pitch         string
	Emotion       string
	SoundEffect   string
	QualityTier   string // turbo | hd
	OutputFormat  string // mp3 | wav | ogg
	Count         int
	Routing       *workspace.ResolvedUserRouting
}

// TextCompletionRequest executes a real billed chat completion via internal gateway Relay.
type TextCompletionRequest struct {
	UserID          int
	ModelName       string
	SystemPrompt    string
	UserPrompt      string
	RoutingStrategy string
	MaxTokens       int
	Routing         *workspace.ResolvedUserRouting
}

type TextCompletionResult struct {
	Text        string
	ModelName   string
	ChannelID   int
	ChannelName string
	QuotaCost   int64
}

// GatewayTaskSyncResult returns live status/outputs/refund facts from model.Task / model.Midjourney.
type GatewayTaskSyncResult struct {
	Found             bool
	Status            string // queued | running | succeeded | failed
	Progress          int
	Outputs           []StudioTaskOutput
	UpstreamError     string
	FundingFinalized  bool
	GatewayRefunded   bool
	RefundedQuota     int64
	SettledQuota      int64
	ActualDurationSec int
}

// VoicePreviewTTSRequest synthesizes a short one-time preview clip for a preset voice
// that is persisted permanently into the server disk cache (W-42).
type VoicePreviewTTSRequest struct {
	VoiceID         string
	UpstreamVoiceID string
	VoiceName       string
	Gender          string
	Languages       string
	Text            string
	OutputFormat    string // mp3 | wav | ogg
}

type VoicePreviewTTSResult struct {
	AudioBytes  []byte
	ContentType string
}

type (
	ImageExecutorFunc          func(ctx context.Context, req ImageSubmitRequest) (*StudioExecutionResult, error)
	VideoExecutorFunc          func(ctx context.Context, req VideoSubmitRequest) (*StudioExecutionResult, error)
	VideoRemixExecutorFunc     func(ctx context.Context, req VideoRemixRequest) (*StudioExecutionResult, error)
	AudioMusicExecutorFunc     func(ctx context.Context, req AudioMusicSubmitRequest) (*StudioExecutionResult, error)
	AudioTTSExecutorFunc       func(ctx context.Context, req AudioTTSSubmitRequest) (*StudioExecutionResult, error)
	AudioVoicePreviewTTSFunc   func(ctx context.Context, req VoicePreviewTTSRequest) (*VoicePreviewTTSResult, error)
	TextCompletionExecutorFunc func(ctx context.Context, req TextCompletionRequest) (*TextCompletionResult, error)
	TaskSyncExecutorFunc       func(ctx context.Context, userID int, protocol, gatewayTaskID string) (*GatewayTaskSyncResult, error)
	AudioDurationProbeFunc     func(ctx context.Context, filename string, mimeType string, data []byte) (float64, error)
)

// ExecutorSet bundles all gateway runtime bridges injected by controller.
type ExecutorSet struct {
	Image           ImageExecutorFunc
	Video           VideoExecutorFunc
	VideoRemix      VideoRemixExecutorFunc
	AudioMusic      AudioMusicExecutorFunc
	AudioTTS        AudioTTSExecutorFunc
	VoicePreviewTTS AudioVoicePreviewTTSFunc
	TextCompletion  TextCompletionExecutorFunc
	TaskSync        TaskSyncExecutorFunc
	ProbeDuration   AudioDurationProbeFunc
}

var (
	executorsMu sync.RWMutex
	executors   ExecutorSet
)

// SetExecutors wires the real gateway relay/task bridges (or test stubs in unit tests).
func SetExecutors(set ExecutorSet) {
	executorsMu.Lock()
	defer executorsMu.Unlock()
	if set.Image != nil {
		executors.Image = set.Image
	}
	if set.Video != nil {
		executors.Video = set.Video
	}
	if set.VideoRemix != nil {
		executors.VideoRemix = set.VideoRemix
	}
	if set.AudioMusic != nil {
		executors.AudioMusic = set.AudioMusic
	}
	if set.AudioTTS != nil {
		executors.AudioTTS = set.AudioTTS
	}
	if set.VoicePreviewTTS != nil {
		executors.VoicePreviewTTS = set.VoicePreviewTTS
	}
	if set.TextCompletion != nil {
		executors.TextCompletion = set.TextCompletion
	}
	if set.TaskSync != nil {
		executors.TaskSync = set.TaskSync
	}
	if set.ProbeDuration != nil {
		executors.ProbeDuration = set.ProbeDuration
	}
}

// ReplaceExecutors replaces the entire ExecutorSet (primarily for deterministic tests).
func ReplaceExecutors(set ExecutorSet) ExecutorSet {
	executorsMu.Lock()
	defer executorsMu.Unlock()
	prev := executors
	executors = set
	return prev
}

func getExecutors() ExecutorSet {
	executorsMu.RLock()
	defer executorsMu.RUnlock()
	return executors
}
