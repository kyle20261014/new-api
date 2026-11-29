package studios

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	MaxLyricsRunes = 8000
	MaxTTSRunes    = 100000
)

// GenerateLyricsRequest backs the structured "AI 生成歌词" modal (A15).
type GenerateLyricsRequest struct {
	Description     string `json:"description"`
	Title           string `json:"title"`
	ExistingLyrics  string `json:"existing_lyrics"`
	ModelName       string `json:"model_name"`
	RoutingStrategy string `json:"routing_strategy"`
}

type GenerateLyricsResponse struct {
	Title     string `json:"title"`
	Lyrics    string `json:"lyrics"`
	ModelName string `json:"model_name"`
	QuotaCost int64  `json:"quota_cost"`
}

// MusicGenerateRequest is the structured submission contract for Suno & Hailuo Music 2.5/2.5+ (A15).
type MusicGenerateRequest struct {
	ModelName    string         `json:"model_name"`
	Mode         string         `json:"mode"` // song | instrumental
	Title        string         `json:"title"`
	Lyrics       string         `json:"lyrics"`
	Style        string         `json:"style"`
	Version      string         `json:"version"`
	VocalGender  string         `json:"vocal_gender"` // auto | male | female
	SampleRate   int            `json:"sample_rate"`
	Bitrate      int            `json:"bitrate"`
	Count        int            `json:"count"`
	ExtraParams  map[string]any `json:"extra_params"`
	ClientTaskID string         `json:"client_task_id,omitempty"`
}

// TTSGenerateRequest is the structured submission contract for Fine-Grained TTS (A15).
type TTSGenerateRequest struct {
	ModelName     string  `json:"model_name"`
	Text          string  `json:"text"`
	VoiceID       string  `json:"voice_id"`
	VoiceName     string  `json:"voice_name"`
	VoiceGender   string  `json:"voice_gender"` // female | male | ""
	ClonedVoiceID string  `json:"cloned_voice_id"`
	Speed         float64 `json:"speed"`         // 0.5..2.0
	Pitch         string  `json:"pitch"`         // deep | low | standard | high | bright
	Emotion       string  `json:"emotion"`       // auto | happy | sad | angry | fear | surprised | calm
	SoundEffect   string  `json:"sound_effect"`  // none | echo | hall | phone | robotic
	QualityTier   string  `json:"quality_tier"`  // turbo | hd
	OutputFormat  string  `json:"output_format"` // mp3 | wav | ogg
	Count         int     `json:"count"`
	ClientTaskID  string  `json:"client_task_id,omitempty"`
}

func normalizeVoiceGender(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "f", "female":
		return "female"
	case "m", "male":
		return "male"
	case "", "auto", "all":
		return "auto"
	default:
		return strings.ToLower(strings.TrimSpace(raw))
	}
}

// EstimateTTSBillableChars computes character count under the rule: 1 CJK rune ≈ 2 chars, ASCII = 1 char.
func EstimateTTSBillableChars(text string) int {
	total := 0
	for _, r := range text {
		if r > 0x7F {
			total += 2
		} else {
			total += 1
		}
	}
	return total
}

func parseLyricsOutput(raw, fallbackTitle string) (title, lyrics string) {
	trimmed := strings.TrimSpace(raw)
	title = strings.TrimSpace(fallbackTitle)
	lines := strings.Split(trimmed, "\n")
	if len(lines) > 0 {
		first := strings.TrimSpace(lines[0])
		lower := strings.ToLower(first)
		if strings.HasPrefix(lower, "title:") || strings.HasPrefix(first, "标题:") || strings.HasPrefix(first, "标题：") {
			if idx := strings.IndexAny(first, ":："); idx >= 0 {
				extracted := strings.Trim(strings.TrimSpace(first[idx+1:]), `《》""''`)
				if extracted != "" {
					title = extracted
				}
			}
			lyrics = strings.TrimSpace(strings.Join(lines[1:], "\n"))
			return title, lyrics
		}
	}
	if title == "" {
		title = "Untitled Song"
	}
	return title, trimmed
}

// GenerateStructuredLyrics runs real gateway-billed text generation for the structured Lyrics Modal (A15).
func GenerateStructuredLyrics(ctx context.Context, db *gorm.DB, userID int, req GenerateLyricsRequest) (*GenerateLyricsResponse, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	req.Description = strings.TrimSpace(req.Description)
	req.Title = strings.TrimSpace(req.Title)
	req.ExistingLyrics = strings.TrimSpace(req.ExistingLyrics)
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return nil, common.NewMessage("Writing model is required")
	}
	if req.Description == "" && req.Title == "" && req.ExistingLyrics == "" {
		return nil, common.NewMessage("Please enter a theme description, title, or existing lyrics")
	}
	if utf8.RuneCountInString(req.ExistingLyrics) > MaxLyricsRunes {
		return nil, common.NewMessage("Existing lyrics exceed maximum length of 8000 characters")
	}

	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}
	if strat := strings.TrimSpace(req.RoutingStrategy); slices.Contains(workspace.AllowedStrategies, strat) {
		routing.Strategy = strat
	}
	exec := getExecutors().TextCompletion
	if exec == nil {
		return nil, common.NewMessage("Lyrics writing text relay executor is unavailable")
	}

	var b strings.Builder
	if req.ExistingLyrics != "" {
		b.WriteString("Edit and continue the following existing lyrics while keeping rhythm and song section tags ([Verse], [Chorus], [Bridge], [Outro]):\n")
		b.WriteString(req.ExistingLyrics)
		b.WriteString("\n\n")
	} else {
		b.WriteString("Write a complete original song with clean structure tags ([Intro], [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Bridge], [Outro]).\n")
	}
	if req.Title != "" {
		fmt.Fprintf(&b, "Song title: %s\n", req.Title)
	} else {
		b.WriteString("Also invent a fitting title on the first line as `Title: <Song Title>`.\n")
	}
	if req.Description != "" {
		fmt.Fprintf(&b, "Theme / mood / scenario: %s\n", req.Description)
	}

	completion, err := exec(ctx, TextCompletionRequest{
		UserID:          userID,
		ModelName:       req.ModelName,
		SystemPrompt:    "You are a professional songwriter and lyricist. Output the title line `Title: ...` followed by structured lyrics only, with no markdown code fences or extra commentary.",
		UserPrompt:      b.String(),
		RoutingStrategy: routing.Strategy,
		MaxTokens:       1600,
		Routing:         routing,
	})
	if err != nil {
		return nil, err
	}
	title, lyrics := parseLyricsOutput(completion.Text, req.Title)
	return &GenerateLyricsResponse{
		Title:     title,
		Lyrics:    lyrics,
		ModelName: req.ModelName,
		QuotaCost: completion.QuotaCost,
	}, nil
}

func validateAndNormalizeMusicRequest(req *MusicGenerateRequest) (protocol, promptSummary string, paramsSnapshot map[string]any, err error) {
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return "", "", nil, common.NewMessage("Model name is required")
	}
	req.Mode = strings.TrimSpace(strings.ToLower(req.Mode))
	if req.Mode == "" {
		req.Mode = "song"
	}
	if req.Mode != "song" && req.Mode != "instrumental" {
		return "", "", nil, common.NewMessage("Music mode must be song or instrumental")
	}
	req.Lyrics = strings.TrimSpace(req.Lyrics)
	req.Style = strings.TrimSpace(req.Style)
	req.Title = strings.TrimSpace(req.Title)
	if req.Mode == "instrumental" && req.Style == "" {
		return "", "", nil, common.NewMessage("Style description is required for instrumental mode")
	}
	if req.Mode == "song" && req.Lyrics == "" && req.Style == "" {
		return "", "", nil, common.NewMessage("Lyrics or style description is required")
	}
	if utf8.RuneCountInString(req.Lyrics) > MaxLyricsRunes {
		return "", "", nil, common.NewMessage("Lyrics exceed maximum length of 8000 characters")
	}
	if req.Count == 0 {
		req.Count = 1
	}
	if req.Count < 1 || req.Count > MaxStudioAudioCount {
		return "", "", nil, common.NewMessage("Audio generation count must be between 1 and {{max}}", map[string]any{
			"max": MaxStudioAudioCount,
		})
	}
	if req.SampleRate == 0 {
		req.SampleRate = 44100
	}
	if req.Bitrate == 0 {
		req.Bitrate = 256000
	}
	req.VocalGender = normalizeVoiceGender(req.VocalGender)

	protocol = "suno"
	lowerModel := strings.ToLower(req.ModelName)
	if strings.Contains(lowerModel, "music-2.5") || strings.Contains(lowerModel, "hailuo") || strings.Contains(lowerModel, "minimax") {
		protocol = "hailuo_music"
	}

	paramsSnapshot = map[string]any{
		"mode":         req.Mode,
		"title":        req.Title,
		"lyrics":       req.Lyrics,
		"style":        req.Style,
		"version":      req.Version,
		"voice_gender": req.VocalGender,
		"sample_rate":  req.SampleRate,
		"bitrate":      req.Bitrate,
		"count":        req.Count,
	}

	promptSummary = req.Style
	if req.Title != "" {
		promptSummary = req.Title + " — " + firstNonEmpty(req.Style, req.Lyrics)
	} else if promptSummary == "" {
		promptSummary = req.Lyrics
	}
	return protocol, promptSummary, paramsSnapshot, nil
}

// SubmitMusicGenerationAsync validates music parameters and model permission quickly, persists a
// queued StudioTask row immediately (with optional client_task_id idempotency), and dispatches
// Suno / Hailuo submission in a detached goroutine.
func SubmitMusicGenerationAsync(ctx context.Context, db *gorm.DB, userID int, req MusicGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	protocol, promptSummary, paramsSnapshot, err := validateAndNormalizeMusicRequest(&req)
	if err != nil {
		return nil, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(req.ClientTaskID)) > maxClientTaskIDRunes {
		return nil, common.NewMessage("Client task ID is too long")
	}
	exec := getExecutors().AudioMusic
	if exec == nil {
		return nil, common.NewMessage("Music generation executor is unavailable")
	}
	if _, err := workspace.GetPermittedWorkspaceModel(ctx, db, userID, req.ModelName); err != nil {
		return nil, err
	}

	taskID, deterministic := resolveStudioTaskID(userID, "audio", req.ClientTaskID)
	task := &StudioTask{
		ID:           taskID,
		UserID:       userID,
		Category:     "audio",
		ModelName:    req.ModelName,
		Protocol:     protocol,
		Status:       TaskStatusQueued,
		Progress:     5,
		Prompt:       promptSummary,
		RefundStatus: RefundStatusNone,
	}
	dto, created, err := createOrReplayQueuedStudioTask(ctx, db, task, paramsSnapshot, nil, deterministic)
	if err != nil {
		return nil, err
	}
	if !created {
		return dto, nil
	}

	reqCopy := req
	launchAsyncStudioTask(db, SnapshotStudioTask{
		ID:        task.ID,
		UserID:    userID,
		Category:  "audio",
		ModelName: reqCopy.ModelName,
		Protocol:  protocol,
	}, asyncStudioPostConfig{
		DefaultProtocol:      protocol,
		DefaultSuccessStatus: TaskStatusQueued,
	}, func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error) {
		return exec(runCtx, AudioMusicSubmitRequest{
			UserID:      userID,
			ModelName:   reqCopy.ModelName,
			Mode:        reqCopy.Mode,
			Title:       reqCopy.Title,
			Lyrics:      reqCopy.Lyrics,
			Style:       reqCopy.Style,
			Version:     reqCopy.Version,
			VocalGender: reqCopy.VocalGender,
			SampleRate:  reqCopy.SampleRate,
			Bitrate:     reqCopy.Bitrate,
			Count:       reqCopy.Count,
			ExtraParams: reqCopy.ExtraParams,
			Routing:     routing,
		})
	})
	return dto, nil
}

// SubmitMusicGeneration validates music parameters (count 1–10) and bridges to Suno / Hailuo Music 2.5/2.5+.
func SubmitMusicGeneration(ctx context.Context, db *gorm.DB, userID int, req MusicGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	protocol, promptSummary, paramsSnapshot, err := validateAndNormalizeMusicRequest(&req)
	if err != nil {
		return nil, err
	}

	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}
	exec := getExecutors().AudioMusic
	if exec == nil {
		return nil, common.NewMessage("Music generation executor is unavailable")
	}

	execRes, execErr := exec(ctx, AudioMusicSubmitRequest{
		UserID:      userID,
		ModelName:   req.ModelName,
		Mode:        req.Mode,
		Title:       req.Title,
		Lyrics:      req.Lyrics,
		Style:       req.Style,
		Version:     req.Version,
		VocalGender: req.VocalGender,
		SampleRate:  req.SampleRate,
		Bitrate:     req.Bitrate,
		Count:       req.Count,
		ExtraParams: req.ExtraParams,
		Routing:     routing,
	})

	task := &StudioTask{
		ID:           newStudioTaskID("audio"),
		UserID:       userID,
		Category:     "audio",
		ModelName:    req.ModelName,
		Protocol:     protocol,
		Status:       TaskStatusQueued,
		Prompt:       promptSummary,
		RefundStatus: RefundStatusNone,
	}
	var outputs []StudioTaskOutput
	if execErr != nil {
		task.Status = TaskStatusFailed
		task.Progress = 100
		task.UpstreamError = execErr.Error()
		task.FinishedAt = time.Now().Unix()
		if execRes != nil {
			task.PreDeductedQuota = execRes.PreDeductedQuota
			task.ChannelID = execRes.ChannelID
			task.ChannelName = execRes.ChannelName
		}
		_ = persistStudioTask(ctx, db, task, paramsSnapshot, nil, nil)
		if task.PreDeductedQuota > 0 {
			_, _ = RefundStudioTaskQuota(ctx, db, task, task.UpstreamError)
		}
		dto := toStudioTaskDTO(task)
		return &dto, nil
	}
	if execRes != nil {
		task.GatewayTaskID = execRes.GatewayTaskID
		task.Protocol = firstNonEmpty(execRes.Protocol, protocol)
		task.Status = firstNonEmpty(execRes.Status, TaskStatusQueued)
		task.Progress = execRes.Progress
		task.ChannelID = execRes.ChannelID
		task.ChannelName = execRes.ChannelName
		task.PreDeductedQuota = execRes.PreDeductedQuota
		task.SettledQuota = execRes.SettledQuota
		outputs = execRes.Outputs
		if task.Status == TaskStatusSucceeded || task.Status == TaskStatusFailed {
			task.FinishedAt = time.Now().Unix()
			if task.Progress < 100 {
				task.Progress = 100
			}
		}
	}
	if err := persistStudioTask(ctx, db, task, paramsSnapshot, nil, outputs); err != nil {
		return nil, err
	}
	dto := toStudioTaskDTO(task)
	return &dto, nil
}

func validateAndNormalizeTTSRequest(req *TTSGenerateRequest) (resolvedGender string, err error) {
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return "", common.NewMessage("Model name is required")
	}
	req.Text = strings.TrimSpace(req.Text)
	if req.Text == "" {
		return "", common.NewMessage("Synthesis text is required")
	}
	if utf8.RuneCountInString(req.Text) > MaxTTSRunes {
		return "", common.NewMessage("Synthesis text exceeds 100,000 characters")
	}
	if req.Speed == 0 {
		req.Speed = 1.0
	}
	if math.IsNaN(req.Speed) || math.IsInf(req.Speed, 0) || req.Speed < 0.5 || req.Speed > 2.0 {
		return "", common.NewMessage("Speech speed must be between 0.5x and 2.0x")
	}
	if req.Count == 0 {
		req.Count = 1
	}
	if req.Count < 1 || req.Count > MaxStudioAudioCount {
		return "", common.NewMessage("Audio generation count must be between 1 and {{max}}", map[string]any{
			"max": MaxStudioAudioCount,
		})
	}
	req.OutputFormat = strings.ToLower(strings.TrimSpace(req.OutputFormat))
	if req.OutputFormat == "" {
		req.OutputFormat = "mp3"
	}
	if !slices.Contains([]string{"mp3", "wav", "ogg"}, req.OutputFormat) {
		return "", common.NewMessage("Output format must be mp3, wav, or ogg")
	}
	req.QualityTier = strings.ToLower(strings.TrimSpace(req.QualityTier))
	if req.QualityTier == "" {
		req.QualityTier = "turbo"
	}
	if req.QualityTier != "turbo" && req.QualityTier != "hd" {
		return "", common.NewMessage("Quality tier must be turbo or hd")
	}
	req.Pitch = strings.ToLower(strings.TrimSpace(req.Pitch))
	if req.Pitch == "" || req.Pitch == "normal" {
		req.Pitch = "standard"
	}
	if req.Emotion == "" {
		req.Emotion = "auto"
	}
	req.SoundEffect = strings.ToLower(strings.TrimSpace(req.SoundEffect))
	if req.SoundEffect == "" {
		req.SoundEffect = "none"
	}
	resolvedGender = normalizeVoiceGender(req.VoiceGender)
	if resolvedGender == "auto" && strings.TrimSpace(req.VoiceID) != "" {
		for _, pv := range PresetVoices {
			if pv.ID == strings.TrimSpace(req.VoiceID) {
				resolvedGender = normalizeVoiceGender(pv.Gender)
				break
			}
		}
	}
	if resolvedGender == "auto" {
		resolvedGender = ""
	}
	return resolvedGender, nil
}

func buildTTSParamsSnapshot(req TTSGenerateRequest, resolvedGender string, activationCharged int64) map[string]any {
	return map[string]any{
		"mode":               "tts",
		"voice_id":           req.VoiceID,
		"voice_name":         req.VoiceName,
		"voice_gender":       resolvedGender,
		"cloned_voice_id":    req.ClonedVoiceID,
		"speed":              req.Speed,
		"pitch":              req.Pitch,
		"emotion":            req.Emotion,
		"sound_effect":       req.SoundEffect,
		"quality_tier":       req.QualityTier,
		"output_format":      req.OutputFormat,
		"count":              req.Count,
		"billable_chars":     EstimateTTSBillableChars(req.Text),
		"activation_charged": activationCharged,
	}
}

// SubmitTTSSynthesisAsync validates TTS parameters, model permission, and (synchronously, in local DB)
// cloned voice 7-day activation guard, persists a queued StudioTask row immediately (with optional
// client_task_id idempotency), and runs upstream audio synthesis + asset persistence in background.
func SubmitTTSSynthesisAsync(ctx context.Context, db *gorm.DB, userID int, req TTSGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	resolvedGender, err := validateAndNormalizeTTSRequest(&req)
	if err != nil {
		return nil, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(req.ClientTaskID)) > maxClientTaskIDRunes {
		return nil, common.NewMessage("Client task ID is too long")
	}
	exec := getExecutors().AudioTTS
	if exec == nil {
		return nil, common.NewMessage("TTS synthesis executor is unavailable")
	}
	if _, err := workspace.GetPermittedWorkspaceModel(ctx, db, userID, req.ModelName); err != nil {
		return nil, err
	}

	taskID, deterministic := resolveStudioTaskID(userID, "audio", req.ClientTaskID)
	if deterministic {
		if existing, found, lookupErr := findExistingDeterministicStudioTask(ctx, db, userID, taskID); lookupErr != nil {
			return nil, lookupErr
		} else if found {
			return existing, nil
		}
	}

	remoteVoiceID := req.VoiceID
	var activationCharged int64
	if strings.TrimSpace(req.ClonedVoiceID) != "" {
		activatedVoice, charged, actErr := ActivateClonedVoiceForSynthesis(ctx, db, userID, strings.TrimSpace(req.ClonedVoiceID), time.Now())
		if actErr != nil {
			return nil, actErr
		}
		remoteVoiceID = firstNonEmpty(activatedVoice.RemoteVoiceID, activatedVoice.ID)
		if req.VoiceName == "" {
			req.VoiceName = activatedVoice.Name
		}
		activationCharged = charged
	}

	paramsSnapshot := buildTTSParamsSnapshot(req, resolvedGender, activationCharged)
	task := &StudioTask{
		ID:           taskID,
		UserID:       userID,
		Category:     "audio",
		ModelName:    req.ModelName,
		Protocol:     "tts",
		Status:       TaskStatusQueued,
		Progress:     5,
		Prompt:       req.Text,
		RefundStatus: RefundStatusNone,
	}
	dto, created, err := createOrReplayQueuedStudioTask(ctx, db, task, paramsSnapshot, nil, deterministic)
	if err != nil {
		return nil, err
	}
	if !created {
		return dto, nil
	}

	reqCopy := req
	launchAsyncStudioTask(db, SnapshotStudioTask{
		ID:        task.ID,
		UserID:    userID,
		Category:  "audio",
		ModelName: reqCopy.ModelName,
		Protocol:  "tts",
	}, asyncStudioPostConfig{
		DefaultProtocol:      "tts",
		DefaultSuccessStatus: TaskStatusSucceeded,
		ActivationCharged:    activationCharged,
	}, func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error) {
		return exec(runCtx, AudioTTSSubmitRequest{
			UserID:        userID,
			ModelName:     reqCopy.ModelName,
			Text:          reqCopy.Text,
			VoiceID:       reqCopy.VoiceID,
			ClonedVoiceID: reqCopy.ClonedVoiceID,
			RemoteVoiceID: remoteVoiceID,
			Speed:         reqCopy.Speed,
			Pitch:         reqCopy.Pitch,
			Emotion:       reqCopy.Emotion,
			SoundEffect:   reqCopy.SoundEffect,
			QualityTier:   reqCopy.QualityTier,
			OutputFormat:  reqCopy.OutputFormat,
			Count:         reqCopy.Count,
			Routing:       routing,
		})
	})
	return dto, nil
}

// SubmitTTSSynthesis validates fine-grained TTS parameters, atomically enforces 7-day activation
// & single-charge activation fee for cloned voices, and executes via gateway TTS relay (A15).
func SubmitTTSSynthesis(ctx context.Context, db *gorm.DB, userID int, req TTSGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	resolvedGender, err := validateAndNormalizeTTSRequest(&req)
	if err != nil {
		return nil, err
	}

	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}

	// Stage-2 Cloned Voice Activation Guard (A15):
	// Atomically verify not expired and charge first-synthesis activation fee ONCE,
	// promoting status from pending_activation -> active_permanent (expires_at = nil).
	remoteVoiceID := req.VoiceID
	var activationCharged int64
	if strings.TrimSpace(req.ClonedVoiceID) != "" {
		activatedVoice, charged, actErr := ActivateClonedVoiceForSynthesis(ctx, db, userID, strings.TrimSpace(req.ClonedVoiceID), time.Now())
		if actErr != nil {
			return nil, actErr
		}
		remoteVoiceID = firstNonEmpty(activatedVoice.RemoteVoiceID, activatedVoice.ID)
		if req.VoiceName == "" {
			req.VoiceName = activatedVoice.Name
		}
		activationCharged = charged
	}

	exec := getExecutors().AudioTTS
	if exec == nil {
		return nil, common.NewMessage("TTS synthesis executor is unavailable")
	}

	paramsSnapshot := buildTTSParamsSnapshot(req, resolvedGender, activationCharged)

	execRes, execErr := exec(ctx, AudioTTSSubmitRequest{
		UserID:        userID,
		ModelName:     req.ModelName,
		Text:          req.Text,
		VoiceID:       req.VoiceID,
		ClonedVoiceID: req.ClonedVoiceID,
		RemoteVoiceID: remoteVoiceID,
		Speed:         req.Speed,
		Pitch:         req.Pitch,
		Emotion:       req.Emotion,
		SoundEffect:   req.SoundEffect,
		QualityTier:   req.QualityTier,
		OutputFormat:  req.OutputFormat,
		Count:         req.Count,
		Routing:       routing,
	})

	task := &StudioTask{
		ID:           newStudioTaskID("audio"),
		UserID:       userID,
		Category:     "audio",
		ModelName:    req.ModelName,
		Protocol:     "tts",
		Status:       TaskStatusSucceeded,
		Prompt:       req.Text,
		RefundStatus: RefundStatusNone,
	}
	var outputs []StudioTaskOutput
	if execErr != nil {
		task.Status = TaskStatusFailed
		task.Progress = 100
		task.UpstreamError = execErr.Error()
		task.FinishedAt = time.Now().Unix()
		_ = persistStudioTask(ctx, db, task, paramsSnapshot, nil, nil)
		dto := toStudioTaskDTO(task)
		return &dto, nil
	}
	if execRes != nil {
		task.GatewayTaskID = execRes.GatewayTaskID
		task.Status = firstNonEmpty(execRes.Status, TaskStatusSucceeded)
		task.Progress = max(execRes.Progress, 100)
		task.ChannelID = execRes.ChannelID
		task.ChannelName = execRes.ChannelName
		task.PreDeductedQuota = execRes.PreDeductedQuota
		task.SettledQuota = execRes.SettledQuota + activationCharged
		task.FinishedAt = time.Now().Unix()
		outputs = execRes.Outputs
	}
	if err := persistStudioTask(ctx, db, task, paramsSnapshot, nil, outputs); err != nil {
		return nil, err
	}
	dto := toStudioTaskDTO(task)
	return &dto, nil
}

// buildPresetVoicePreviewWAV synthesizes a clean, valid 1.2s stereo/mono PCM WAV preview tone
// unique to the voice profile's pitch/gender so every preset voice previews reliably with zero external URLs.
func buildPresetVoicePreviewWAV(voice PresetVoiceItem) []byte {
	const sampleRate = 16000
	const durationSec = 1.2
	numSamples := int(sampleRate * durationSec)
	baseFreq := 310.0
	if voice.Gender == "male" {
		baseFreq = 165.0
	}
	// Deterministic slight pitch offset per voice ID
	var hash int
	for _, ch := range voice.ID {
		hash = (hash*31 + int(ch)) % 97
	}
	freq := baseFreq + float64(hash)*1.4

	dataLen := numSamples * 2
	var buf bytes.Buffer
	buf.Grow(44 + dataLen)
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+dataLen))
	buf.WriteString("WAVEfmt ")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16)) // PCM chunk size
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))  // PCM format
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))  // Mono
	_ = binary.Write(&buf, binary.LittleEndian, uint32(sampleRate))
	_ = binary.Write(&buf, binary.LittleEndian, uint32(sampleRate*2))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(2))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(16))
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(dataLen))

	for i := range numSamples {
		t := float64(i) / float64(sampleRate)
		env := 1.0
		if t < 0.08 {
			env = t / 0.08
		} else if t > durationSec-0.18 {
			env = (durationSec - t) / 0.18
		}
		if env < 0 {
			env = 0
		}
		// Gentle three-note melodic contour simulating speech cadence
		mult := 1.0
		if t > 0.4 && t < 0.8 {
			mult = 1.122
		} else if t >= 0.8 {
			mult = 1.26
		}
		sample := (0.65*math.Sin(2*math.Pi*freq*mult*t) + 0.25*math.Sin(4*math.Pi*freq*mult*t)) * env * 0.35
		pcm := int16(sample * 32767)
		_ = binary.Write(&buf, binary.LittleEndian, pcm)
	}
	return buf.Bytes()
}

// ============================================================================
// HTTP Handlers (A15 Audio)
// ============================================================================

func HandleGenerateLyrics(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req GenerateLyricsRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	res, err := GenerateStructuredLyrics(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

func HandleMusicGenerate(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512*1024)
	var req MusicGenerateRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	dto, err := SubmitMusicGenerationAsync(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}

func HandleTTSGenerate(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512*1024)
	var req TTSGenerateRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	dto, err := SubmitTTSSynthesisAsync(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}

func HandleVoicePreviewSample(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	voiceID := strings.TrimSpace(c.Param("voice_id"))
	for _, v := range PresetVoices {
		if v.ID == voiceID {
			wav := buildPresetVoicePreviewWAV(v)
			c.Header("Cache-Control", "private, max-age=3600")
			c.Header("X-Content-Type-Options", "nosniff")
			c.Data(http.StatusOK, "audio/wav", wav)
			return
		}
	}
	c.AbortWithStatus(http.StatusNotFound)
}
