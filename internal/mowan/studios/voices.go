package studios

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gabriel-vasile/mimetype"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const SystemTaskTypeClonedVoiceExpiry = "mowan_cloned_voice_expiry"

// PresetVoiceItem describes one preset voice in the 7-category 40-voice TTS catalog (A15 / W-42).
type PresetVoiceItem struct {
	ID               string `json:"id"`
	UpstreamVoiceID  string `json:"upstream_voice_id,omitempty"`
	Name             string `json:"name"`
	Category         string `json:"category"`
	Gender           string `json:"gender"` // female | male
	Languages        string `json:"languages"`
	Style            string `json:"style"`
	SampleURL        string `json:"sample_url"`
	PreviewAvailable bool   `json:"preview_available"`
	IsOfficial       bool   `json:"is_official"`
}

// PresetVoices holds 40 preset voices spanning 7 scenario categories (>= 38 required by A15).
var PresetVoices = []PresetVoiceItem{
	// 1. 通用场景 (13)
	{ID: "voice-01", Name: "Vivi 2.0", Category: "通用场景", Gender: "female", Languages: "中文/英语", Style: "亲切自然", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-01", IsOfficial: true},
	{ID: "voice-02", Name: "小何 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "温柔知性", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-02", IsOfficial: true},
	{ID: "voice-03", Name: "云舟 2.0", Category: "通用场景", Gender: "male", Languages: "中文", Style: "沉稳磁性", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-03", IsOfficial: true},
	{ID: "voice-04", Name: "小天 2.0", Category: "通用场景", Gender: "male", Languages: "中文", Style: "阳光青年", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-04", IsOfficial: true},
	{ID: "voice-05", Name: "刘飞 2.0", Category: "通用场景", Gender: "male", Languages: "中文", Style: "新闻播报", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-05", IsOfficial: true},
	{ID: "voice-06", Name: "魅力苏菲 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "成熟魅力", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-06", IsOfficial: true},
	{ID: "voice-07", Name: "清新女声 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "清爽明亮", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-07", IsOfficial: true},
	{ID: "voice-08", Name: "甜美小源 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "甜美活力", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-08", IsOfficial: true},
	{ID: "voice-09", Name: "甜美桃子 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "软萌可爱", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-09", IsOfficial: true},
	{ID: "voice-10", Name: "爽快思思 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "干练爽快", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-10", IsOfficial: true},
	{ID: "voice-11", Name: "邻家女孩 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "自然生活", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-11", IsOfficial: true},
	{ID: "voice-12", Name: "少年梓辛 2.0", Category: "通用场景", Gender: "male", Languages: "中文", Style: "少年感", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-12", IsOfficial: true},
	{ID: "voice-13", Name: "魅力女友 2.0", Category: "通用场景", Gender: "female", Languages: "中文", Style: "亲昵耳语", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-13", IsOfficial: true},

	// 2. 角色扮演 (7)
	{ID: "voice-14", Name: "知性灣灣 2.0", Category: "角色扮演", Gender: "female", Languages: "中文", Style: "知性姐姐", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-14", IsOfficial: true},
	{ID: "voice-15", Name: "撒娇学妹 2.0", Category: "角色扮演", Gender: "female", Languages: "中文", Style: "撒娇可爱", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-15", IsOfficial: true},
	{ID: "voice-16", Name: "可爱女生", Category: "角色扮演", Gender: "female", Languages: "中文", Style: "元气少女", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-16", IsOfficial: true},
	{ID: "voice-17", Name: "调皮公主", Category: "角色扮演", Gender: "female", Languages: "中文", Style: "傲娇俏皮", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-17", IsOfficial: true},
	{ID: "voice-18", Name: "爽朗少年", Category: "角色扮演", Gender: "male", Languages: "中文", Style: "爽朗率真", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-18", IsOfficial: true},
	{ID: "voice-19", Name: "天才同桌", Category: "角色扮演", Gender: "male", Languages: "中文", Style: "冷静学霸", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-19", IsOfficial: true},
	{ID: "voice-20", Name: "古风剑客", Category: "角色扮演", Gender: "male", Languages: "中文", Style: "侠气沉稳", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-20", IsOfficial: true},

	// 3. 视频配音 (7)
	{ID: "voice-21", Name: "佩奇猪 2.0", Category: "视频配音", Gender: "female", Languages: "中文", Style: "童趣搞怪", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-21", IsOfficial: true},
	{ID: "voice-22", Name: "猴哥 2.0", Category: "视频配音", Gender: "male", Languages: "中文", Style: "夸张喜剧", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-22", IsOfficial: true},
	{ID: "voice-23", Name: "大壹 2.0", Category: "视频配音", Gender: "male", Languages: "中文", Style: "纪录片旁白", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-23", IsOfficial: true},
	{ID: "voice-24", Name: "黑猫侦探社咪仔 2.0", Category: "视频配音", Gender: "female", Languages: "中文", Style: "悬疑叙事", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-24", IsOfficial: true},
	{ID: "voice-25", Name: "鸡汤女 2.0", Category: "视频配音", Gender: "female", Languages: "中文", Style: "情感治愈", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-25", IsOfficial: true},
	{ID: "voice-26", Name: "流畅女声 2.0", Category: "视频配音", Gender: "female", Languages: "中文", Style: "广告口播", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-26", IsOfficial: true},
	{ID: "voice-27", Name: "儒雅逸辰 2.0", Category: "视频配音", Gender: "male", Languages: "中文", Style: "儒雅古风", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-27", IsOfficial: true},

	// 4. 多语种 (5)
	{ID: "voice-28", Name: "Tim", Category: "多语种", Gender: "male", Languages: "English", Style: "Broadcast", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-28", IsOfficial: true},
	{ID: "voice-29", Name: "Dacey", Category: "多语种", Gender: "female", Languages: "English", Style: "Natural", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-29", IsOfficial: true},
	{ID: "voice-30", Name: "Stokie", Category: "多语种", Gender: "male", Languages: "English", Style: "Deep Baritone", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-30", IsOfficial: true},
	{ID: "voice-31", Name: "Haruka", Category: "多语种", Gender: "female", Languages: "日本語", Style: "明朗播音", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-31", IsOfficial: true},
	{ID: "voice-32", Name: "Camille", Category: "多语种", Gender: "female", Languages: "Français", Style: "优雅知性", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-32", IsOfficial: true},

	// 5. 教育场景 (2)
	{ID: "voice-33", Name: "Tina老师 2.0", Category: "教育场景", Gender: "female", Languages: "中文/英语", Style: "耐心讲解", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-33", IsOfficial: true},
	{ID: "voice-34", Name: "陈教授 2.0", Category: "教育场景", Gender: "male", Languages: "中文", Style: "学术讲坛", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-34", IsOfficial: true},

	// 6. 客服场景 (4)
	{ID: "voice-35", Name: "暖阳女声 2.0", Category: "客服场景", Gender: "female", Languages: "中文", Style: "温暖安抚", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-35", IsOfficial: true},
	{ID: "voice-36", Name: "轻盈朵朵 2.0", Category: "客服场景", Gender: "female", Languages: "中文", Style: "轻快礼貌", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-36", IsOfficial: true},
	{ID: "voice-37", Name: "温婉珊珊 2.0", Category: "客服场景", Gender: "female", Languages: "中文", Style: "温婉耐心", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-37", IsOfficial: true},
	{ID: "voice-38", Name: "热情艾娜 2.0", Category: "客服场景", Gender: "female", Languages: "中文", Style: "热情主动", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-38", IsOfficial: true},

	// 7. 有声阅读 (2)
	{ID: "voice-39", Name: "儿童绘本 2.0", Category: "有声阅读", Gender: "female", Languages: "中文", Style: "绘本讲故事", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-39", IsOfficial: true},
	{ID: "voice-40", Name: "书房夜读 2.0", Category: "有声阅读", Gender: "male", Languages: "中文", Style: "深夜电台", SampleURL: "/api/mowan/workspace/studios/voices/sample/voice-40", IsOfficial: true},
}

// AllowedCloneAudioMimes restricts voice cloning uploads strictly to MP3 / M4A / WAV (A15).
var AllowedCloneAudioMimes = []string{
	"audio/mpeg",
	"audio/wav",
	"audio/x-wav",
	"audio/mp4",
	"audio/x-m4a",
	"video/mp4", // M4A containers sometimes sniff as mp4 container
}

// ValidateCloneAudioFile verifies format (MP3/M4A/WAV via magic bytes), size <= 20MB, and probes duration.
func ValidateCloneAudioFile(ctx context.Context, filename string, data []byte, minSec, maxSec float64) (mimeStr string, durationSec float64, err error) {
	if len(data) == 0 {
		return "", 0, common.NewMessage("Audio file cannot be empty")
	}
	if int64(len(data)) > CloneMaxFileBytes {
		return "", 0, common.NewMessage("Audio file exceeds 20 MB limit")
	}
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	if ext != "" && !slices.Contains([]string{".mp3", ".m4a", ".wav"}, ext) {
		return "", 0, common.NewMessage("Voice clone audio must be MP3, M4A, or WAV")
	}

	detected := mimetype.Detect(data)
	mimeStr = ""
	if detected != nil {
		mimeStr = strings.ToLower(strings.TrimSpace(detected.String()))
		if base, _, ok := strings.Cut(mimeStr, ";"); ok {
			mimeStr = strings.TrimSpace(base)
		}
	}
	// Accept raw MP3 frames starting with ID3 or MPEG sync word (0xFF 0xE0+) even on tiny test buffers.
	if mimeStr == "application/octet-stream" && ext == ".mp3" && looksLikeMP3(data) {
		mimeStr = "audio/mpeg"
	}
	if !slices.Contains(AllowedCloneAudioMimes, mimeStr) {
		return "", 0, common.NewMessage("Unsupported audio format ({{mime}}); only MP3, M4A, and WAV are accepted", map[string]any{
			"mime": mimeStr,
		})
	}
	if mimeStr == "video/mp4" && ext != ".m4a" {
		return "", 0, common.NewMessage("Only MP3, M4A, and WAV audio files are accepted")
	}

	dur, probeErr := ProbeAudioDurationSeconds(ctx, filename, mimeStr, data)
	if probeErr != nil || math.IsNaN(dur) || math.IsInf(dur, 0) || dur <= 0 {
		return "", 0, common.NewMessage("Unable to determine valid audio duration; please upload a valid MP3, M4A, or WAV file")
	}
	if minSec > 0 && dur < minSec-0.05 {
		return "", dur, common.NewMessage("Source audio duration ({{dur}}s) is shorter than minimum required {{min}}s", map[string]any{
			"dur": fmt.Sprintf("%.1f", dur),
			"min": int(minSec),
		})
	}
	if maxSec > 0 && dur > maxSec+0.05 {
		return "", dur, common.NewMessage("Audio duration ({{dur}}s) exceeds maximum allowed {{max}}s", map[string]any{
			"dur": fmt.Sprintf("%.1f", dur),
			"max": int(maxSec),
		})
	}
	return mimeStr, math.Round(dur*100) / 100, nil
}

func looksLikeMP3(data []byte) bool {
	if len(data) < 4 {
		return false
	}
	if bytes.HasPrefix(data, []byte("ID3")) {
		return true
	}
	return data[0] == 0xFF && (data[1]&0xE0) == 0xE0
}

// ProbeAudioDurationSeconds inspects audio headers directly (RIFF/WAV, MP3 frames, M4A mvhd atom)
// and falls back to the injected ffprobe executor when available.
func ProbeAudioDurationSeconds(ctx context.Context, filename, mimeType string, data []byte) (float64, error) {
	// 1. Pure-Go RIFF WAV parser (exact duration without spawning a process)
	if dur, ok := parseWAVDuration(data); ok {
		return dur, nil
	}
	// 2. Pure-Go ISO BMFF / M4A mvhd atom parser
	if dur, ok := parseM4ADuration(data); ok {
		return dur, nil
	}
	// 3. Injected ffprobe runner (when configured in production)
	if probeFn := getExecutors().ProbeDuration; probeFn != nil {
		if dur, err := probeFn(ctx, filename, mimeType, data); err == nil && dur > 0 {
			return dur, nil
		}
	}
	// 4. Pure-Go MP3 CBR/header estimate fallback
	if dur, ok := parseMP3Duration(data); ok {
		return dur, nil
	}
	return 0, errors.New("unable to probe audio duration")
}

func parseWAVDuration(data []byte) (float64, bool) {
	if len(data) < 44 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		return 0, false
	}
	var byteRate uint32
	var dataSize uint32
	offset := 12
	for offset+8 <= len(data) {
		chunkID := string(data[offset : offset+4])
		chunkSize := binary.LittleEndian.Uint32(data[offset+4 : offset+8])
		offset += 8
		if chunkID == "fmt " && chunkSize >= 16 && offset+16 <= len(data) {
			byteRate = binary.LittleEndian.Uint32(data[offset+8 : offset+12])
		} else if chunkID == "data" {
			dataSize = chunkSize
		}
		// Pad byte for odd chunk sizes
		step := int(chunkSize)
		if step%2 == 1 {
			step++
		}
		if step < 0 || offset+step > len(data) {
			if chunkID == "data" && byteRate > 0 {
				// Use declared dataSize even on header-truncated buffers safely bounded
				break
			}
			break
		}
		offset += step
	}
	if byteRate == 0 || dataSize == 0 {
		return 0, false
	}
	dur := float64(dataSize) / float64(byteRate)
	if math.IsNaN(dur) || math.IsInf(dur, 0) || dur <= 0 {
		return 0, false
	}
	return dur, true
}

func parseM4ADuration(data []byte) (float64, bool) {
	idx := bytes.Index(data, []byte("mvhd"))
	if idx < 4 || idx+24 > len(data) {
		return 0, false
	}
	pos := idx + 4
	version := data[pos]
	if version == 0 && pos+20 <= len(data) {
		timescale := binary.BigEndian.Uint32(data[pos+12 : pos+16])
		duration := binary.BigEndian.Uint32(data[pos+16 : pos+20])
		if timescale > 0 && duration > 0 {
			return float64(duration) / float64(timescale), true
		}
	} else if version == 1 && pos+32 <= len(data) {
		timescale := binary.BigEndian.Uint32(data[pos+20 : pos+24])
		duration := binary.BigEndian.Uint64(data[pos+24 : pos+32])
		if timescale > 0 && duration > 0 {
			return float64(duration) / float64(timescale), true
		}
	}
	return 0, false
}

var mp3BitratesV1L3 = [16]int{0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0}

func parseMP3Duration(data []byte) (float64, bool) {
	offset := 0
	if len(data) >= 10 && string(data[0:3]) == "ID3" {
		tagSize := int(data[6]&0x7F)<<21 | int(data[7]&0x7F)<<14 | int(data[8]&0x7F)<<7 | int(data[9]&0x7F)
		offset = 10 + tagSize
	}
	if offset < 0 || offset+4 > len(data) {
		return 0, false
	}
	for i := offset; i+4 <= len(data) && i < offset+4096; i++ {
		if data[i] == 0xFF && (data[i+1]&0xE0) == 0xE0 {
			bitrateIdx := (data[i+2] >> 4) & 0x0F
			kbps := mp3BitratesV1L3[bitrateIdx]
			if kbps > 0 {
				audioBytes := len(data) - i
				dur := float64(audioBytes*8) / float64(kbps*1000)
				if dur > 0 {
					return dur, true
				}
			}
		}
	}
	return 0, false
}

// CreateClonedVoiceInput represents validated dual-slot inputs for cloning a custom voice (A15).
type CreateClonedVoiceInput struct {
	UserID             int
	Name               string
	Provider           string
	SourceFilename     string
	SourceBytes        []byte
	PromptFilename     string
	PromptBytes        []byte
	PromptText         string
	PromptWarningAcked bool
	Now                time.Time
}

// CreateClonedVoice validates dual-slot audio (source 10s–300s, optional prompt <=8s + warning ack),
// saves audio blobs into the unified Asset Library, deducts Stage-1 creation fee if configured,
// and persists mowan_cloned_voices with status = pending_activation and 7-day expires_at.
func CreateClonedVoice(ctx context.Context, db *gorm.DB, store workspace.BlobStore, in CreateClonedVoiceInput) (*ClonedVoice, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	if in.UserID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > 50 {
		return nil, common.NewMessage("Voice name is required and must be within 50 characters")
	}

	// Validate required source audio: MP3/M4A/WAV, 10s–300s, <= 20MB
	srcMime, srcDur, err := ValidateCloneAudioFile(ctx, in.SourceFilename, in.SourceBytes, CloneSourceMinSec, CloneSourceMaxSec)
	if err != nil {
		return nil, err
	}

	// Validate optional prompt audio: MP3/M4A/WAV, <= 8s, <= 20MB, plus mandatory risk warning acknowledgement!
	hasPrompt := len(in.PromptBytes) > 0
	var promptMime string
	var promptDur float64
	if hasPrompt {
		if !in.PromptWarningAcked {
			return nil, common.NewMessage("Please acknowledge the reference audio repeat-playback risk warning before uploading prompt audio")
		}
		promptMime, promptDur, err = ValidateCloneAudioFile(ctx, in.PromptFilename, in.PromptBytes, 0.1, ClonePromptMaxSec)
		if err != nil {
			return nil, err
		}
	}

	fees := LoadVoiceCloneFeeConfig(db)
	refundCreationFee := func() {
		if fees.CreationQuota <= 0 {
			return
		}
		if txErr := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			return mutateUserQuotaTx(ctx, tx, in.UserID, int(fees.CreationQuota))
		}); txErr == nil {
			invalidateStudioUserQuotaCache(db, in.UserID)
		}
	}
	if fees.CreationQuota > 0 {
		if err := ChargeUserWalletQuota(ctx, db, in.UserID, fees.CreationQuota, "voice-clone", "voice_clone_creation", nil); err != nil {
			return nil, err
		}
	}

	srcAsset, err := workspace.SaveAssetRecord(ctx, db, store, workspace.SaveAssetInput{
		UserID:              in.UserID,
		Filename:            firstNonEmpty(in.SourceFilename, "clone-source.wav"),
		DeclaredContentType: srcMime,
		Name:                name + " (Source)",
		Locked:              true,
		Data:                in.SourceBytes,
		Meta:                map[string]any{"duration_sec": srcDur, "voice_clone_slot": "source"},
	})
	if err != nil {
		refundCreationFee()
		return nil, err
	}

	promptAssetID := ""
	if hasPrompt {
		pAsset, pErr := workspace.SaveAssetRecord(ctx, db, store, workspace.SaveAssetInput{
			UserID:              in.UserID,
			Filename:            firstNonEmpty(in.PromptFilename, "clone-prompt.wav"),
			DeclaredContentType: promptMime,
			Name:                name + " (Prompt)",
			Locked:              true,
			Data:                in.PromptBytes,
			Meta:                map[string]any{"duration_sec": promptDur, "voice_clone_slot": "prompt"},
		})
		if pErr != nil {
			refundCreationFee()
			return nil, pErr
		}
		promptAssetID = pAsset.ID
	}

	now := in.Now
	if now.IsZero() {
		now = time.Now()
	}
	expiresAt := now.Add(time.Duration(fees.ExpiryDays) * 24 * time.Hour)
	provider := strings.TrimSpace(in.Provider)
	if provider == "" {
		provider = "minimax"
	}
	voiceID := "vc_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:18]
	row := &ClonedVoice{
		ID:                 voiceID,
		UserID:             in.UserID,
		Name:               name,
		Provider:           provider,
		RemoteVoiceID:      "mowan_" + voiceID,
		SourceAssetID:      srcAsset.ID,
		SourceDurationSec:  srcDur,
		PromptAssetID:      promptAssetID,
		PromptDurationSec:  promptDur,
		PromptText:         strings.TrimSpace(in.PromptText),
		HasPromptAudio:     hasPrompt,
		PromptWarningAcked: in.PromptWarningAcked,
		Status:             VoiceStatusPendingActivation,
		CreationQuota:      fees.CreationQuota,
		ActivationQuota:    fees.ActivationQuota,
		ActivatedAt:        nil,
		ExpiresAt:          &expiresAt,
	}
	if err := db.WithContext(ctx).Create(row).Error; err != nil {
		refundCreationFee()
		return nil, err
	}
	return row, nil
}

// ActivateClonedVoiceForSynthesis atomically verifies a cloned voice is valid and not expired,
// charges its Stage-2 first-synthesis activation fee EXACTLY ONCE across concurrent requests,
// and transitions pending_activation -> active_permanent (clearing ExpiresAt to nil).
func ActivateClonedVoiceForSynthesis(ctx context.Context, db *gorm.DB, userID int, voiceID string, now time.Time) (*ClonedVoice, int64, error) {
	if db == nil {
		return nil, 0, errors.New("studios database unavailable")
	}
	if now.IsZero() {
		now = time.Now()
	}
	var voice ClonedVoice
	if err := db.WithContext(ctx).First(&voice, "id = ? AND user_id = ?", voiceID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, 0, common.NewMessage("Cloned voice not found")
		}
		return nil, 0, err
	}
	if voice.Status == VoiceStatusDeleted {
		return nil, 0, common.NewMessage("Cloned voice has been deleted")
	}
	if voice.Status == VoiceStatusExpired {
		return nil, 0, common.NewMessage("Cloned voice expired because it was not activated within 7 days")
	}
	if voice.Status == VoiceStatusActivePermanent {
		// Already permanently activated -> NEVER charge activation fee again!
		return &voice, 0, nil
	}
	// Check 7-day expiration window before activation
	if voice.ExpiresAt != nil && now.After(*voice.ExpiresAt) {
		_ = db.WithContext(ctx).Model(&ClonedVoice{}).
			Where("id = ? AND user_id = ? AND status = ?", voice.ID, userID, VoiceStatusPendingActivation).
			Updates(map[string]any{"status": VoiceStatusExpired, "updated_at": now.Unix()}).Error
		return nil, 0, common.NewMessage("Cloned voice expired because it was not activated within 7 days")
	}

	// Atomically claim the single pending_activation -> active_permanent transition and charge
	// the activation fee inside ONE DB transaction (rolls back together on insufficient quota).
	activationFee := voice.ActivationQuota
	if activationFee > int64(common.MaxQuota) {
		return nil, 0, common.NewMessage("Charge exceeds single-request billing limit")
	}

	var charged int64
	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&ClonedVoice{}).
			Where("id = ? AND user_id = ? AND status = ?", voice.ID, userID, VoiceStatusPendingActivation).
			Updates(map[string]any{
				"status":       VoiceStatusActivePermanent,
				"activated_at": now,
				"expires_at":   nil,
				"updated_at":   now.Unix(),
			})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			// Concurrent request already activated or expired it; re-read state without double-charging!
			var latest ClonedVoice
			if reloadErr := tx.First(&latest, "id = ? AND user_id = ?", voice.ID, userID).Error; reloadErr != nil {
				return reloadErr
			}
			voice = latest
			if voice.Status != VoiceStatusActivePermanent {
				return common.NewMessage("Cloned voice is no longer available for synthesis")
			}
			return nil
		}
		if activationFee > 0 {
			if err := mutateUserQuotaTx(ctx, tx, userID, -int(activationFee)); err != nil {
				return err
			}
			charged = activationFee
		}
		voice.Status = VoiceStatusActivePermanent
		tCopy := now
		voice.ActivatedAt = &tCopy
		voice.ExpiresAt = nil
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	if charged > 0 {
		invalidateStudioUserQuotaCache(db, userID)
		recordStudioBillingLog(ctx, db, userID, model.LogTypeConsume, "voice-clone-activation", int(charged), "voice_clone_first_activation", nil, nil)
	}
	return &voice, charged, nil
}

// ExpireUnusedClonedVoices sweeps pending_activation cloned voices whose 7-day window has elapsed,
// marking them expired while NEVER touching active_permanent voices (A15 system task).
func ExpireUnusedClonedVoices(ctx context.Context, db *gorm.DB, now time.Time) (int64, error) {
	if db == nil {
		return 0, errors.New("studios database unavailable")
	}
	if now.IsZero() {
		now = time.Now()
	}
	res := db.WithContext(ctx).Model(&ClonedVoice{}).
		Where("status = ? AND expires_at IS NOT NULL AND expires_at < ?", VoiceStatusPendingActivation, now).
		Updates(map[string]any{
			"status":     VoiceStatusExpired,
			"updated_at": now.Unix(),
		})
	return res.RowsAffected, res.Error
}

// ============================================================================
// HTTP Handlers (A15 Voices & Dual-Slot Voice Clone)
// ============================================================================

func HandleListVoices(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	// Mark any just-elapsed pending voices expired before returning so UI stays strictly accurate.
	_, _ = ExpireUnusedClonedVoices(c.Request.Context(), model.DB, time.Now())

	var cloned []ClonedVoice
	if err := model.DB.WithContext(c.Request.Context()).
		Where("user_id = ? AND status <> ?", userID, VoiceStatusDeleted).
		Order("created_at desc").
		Find(&cloned).Error; err != nil {
		writeStudioError(c, err)
		return
	}
	fees := LoadVoiceCloneFeeConfig(model.DB)
	presets := make([]PresetVoiceItem, len(PresetVoices))
	for i, v := range PresetVoices {
		v.SampleURL = middleware.SignWorkspaceMediaURL(v.SampleURL, userID)
		v.PreviewAvailable = IsPresetVoicePreviewAvailable(v)
		presets[i] = v
	}
	common.ApiSuccess(c, gin.H{
		"preset_voices": presets,
		"cloned_voices": cloned,
		"clone_fees":    fees,
	})
}

func HandleCreateClonedVoice(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2*CloneMaxFileBytes+2*1024*1024)
	if err := c.Request.ParseMultipartForm(32 << 20); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid multipart voice clone upload"))
		return
	}

	in := CreateClonedVoiceInput{
		UserID:             userID,
		Name:               strings.TrimSpace(c.PostForm("name")),
		Provider:           strings.TrimSpace(c.PostForm("provider")),
		PromptText:         strings.TrimSpace(c.PostForm("prompt_text")),
		PromptWarningAcked: strings.EqualFold(strings.TrimSpace(c.PostForm("prompt_warning_acked")), "true") || c.PostForm("prompt_warning_acked") == "1",
	}

	readUploadPart := func(field string) (string, []byte, error) {
		fh, err := c.FormFile(field)
		if err != nil {
			return "", nil, err
		}
		if fh.Size > CloneMaxFileBytes {
			return "", nil, common.NewMessage("Audio file exceeds 20 MB limit")
		}
		f, err := fh.Open()
		if err != nil {
			return "", nil, common.NewMessage("Failed to open uploaded audio")
		}
		defer f.Close()
		data, err := io.ReadAll(io.LimitReader(f, CloneMaxFileBytes+1))
		if err != nil || int64(len(data)) > CloneMaxFileBytes {
			return "", nil, common.NewMessage("Audio file exceeds 20 MB limit")
		}
		return fh.Filename, data, nil
	}

	if srcAssetID := strings.TrimSpace(c.PostForm("source_asset_id")); srcAssetID != "" {
		asset, data, err := workspace.ReadAssetBytes(c.Request.Context(), model.DB, workspace.DefaultBlobStore(), userID, srcAssetID, CloneMaxFileBytes)
		if err != nil {
			writeStudioError(c, err)
			return
		}
		in.SourceFilename = asset.Name + asset.FileExt
		in.SourceBytes = data
	} else {
		fname, data, err := readUploadPart("source_audio")
		if err != nil {
			if errors.Is(err, http.ErrMissingFile) {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Source audio file is required"))
				return
			}
			writeStudioError(c, err)
			return
		}
		in.SourceFilename = fname
		in.SourceBytes = data
	}

	if promptAssetID := strings.TrimSpace(c.PostForm("prompt_asset_id")); promptAssetID != "" {
		asset, data, err := workspace.ReadAssetBytes(c.Request.Context(), model.DB, workspace.DefaultBlobStore(), userID, promptAssetID, CloneMaxFileBytes)
		if err != nil {
			writeStudioError(c, err)
			return
		}
		in.PromptFilename = asset.Name + asset.FileExt
		in.PromptBytes = data
	} else {
		fname, data, err := readUploadPart("prompt_audio")
		if err != nil && !errors.Is(err, http.ErrMissingFile) {
			writeStudioError(c, err)
			return
		}
		if err == nil {
			in.PromptFilename = fname
			in.PromptBytes = data
		}
	}

	row, err := CreateClonedVoice(c.Request.Context(), model.DB, workspace.DefaultBlobStore(), in)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, row)
}

func HandleDeleteClonedVoice(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	res := model.DB.WithContext(c.Request.Context()).Model(&ClonedVoice{}).
		Where("id = ? AND user_id = ? AND status <> ?", strings.TrimSpace(c.Param("id")), userID, VoiceStatusDeleted).
		Updates(map[string]any{"status": VoiceStatusDeleted, "updated_at": time.Now().Unix()})
	if res.Error != nil {
		writeStudioError(c, res.Error)
		return
	}
	if res.RowsAffected == 0 {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Cloned voice not found"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}
