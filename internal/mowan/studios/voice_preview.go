package studios

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gabriel-vasile/mimetype"
)

const (
	EnvWorkspaceVoicesDir         = "MOWAN_WORKSPACE_VOICES_DIR"
	EnvWorkspaceVoiceCacheDir     = "MOWAN_WORKSPACE_VOICE_CACHE_DIR"
	EnvWorkspaceVoiceCDNBaseURL   = "MOWAN_WORKSPACE_VOICE_CDN_BASE_URL"
	EnvWorkspaceVoicePreviewModel = "MOWAN_WORKSPACE_VOICE_PREVIEW_MODEL"

	maxVoicePreviewBytes   = 2 * 1024 * 1024 // 2 MB cap per short preview clip
	minVoicePreviewBytes   = 128
	voicePreviewHTTPTime   = 10 * time.Second
	maxVoicePreviewRunes   = 80
	voicePreviewDefaultExt = ".mp3"
)

// ErrVoicePreviewUnavailable indicates no static human voice file, disk cache entry,
// configured CDN sample, or preview TTS synthesizer is provisioned for the requested voice.
var ErrVoicePreviewUnavailable = errors.New("preset voice preview audio unavailable")

// ResolvedVoicePreview holds a verified real audio clip ready for streaming/Range delivery.
type ResolvedVoicePreview struct {
	Data        []byte
	ContentType string
	Ext         string
	ModTime     time.Time
	Source      string // static | cache | cdn_cached | tts_cached
}

var (
	voicePreviewConfigMu  sync.RWMutex
	voicePreviewStaticDir string
	voicePreviewCacheDir  string
	voicePreviewCDNBase   string
	voicePreviewHTTP      = &http.Client{Timeout: voicePreviewHTTPTime}

	voicePreviewFlightMu sync.Mutex
	voicePreviewFlights  = map[string]*voicePreviewCall{}
)

type voicePreviewCall struct {
	done chan struct{}
	res  *ResolvedVoicePreview
	err  error
}

// ConfigureVoicePreviewPaths allows startup or unit tests to override the static audio directory,
// persistent disk cache directory, and optional static CDN base URL.
func ConfigureVoicePreviewPaths(staticDir, cacheDir, cdnBaseURL string) {
	voicePreviewConfigMu.Lock()
	voicePreviewStaticDir = strings.TrimSpace(staticDir)
	voicePreviewCacheDir = strings.TrimSpace(cacheDir)
	voicePreviewCDNBase = strings.TrimRight(strings.TrimSpace(cdnBaseURL), "/")
	voicePreviewConfigMu.Unlock()
}

// SetVoicePreviewHTTPClient overrides the HTTP client used when fetching optional CDN voice previews (for tests).
func SetVoicePreviewHTTPClient(client *http.Client) {
	voicePreviewConfigMu.Lock()
	if client != nil {
		voicePreviewHTTP = client
	} else {
		voicePreviewHTTP = &http.Client{Timeout: voicePreviewHTTPTime}
	}
	voicePreviewConfigMu.Unlock()
}

func resolveVoiceStaticDirs() []string {
	voicePreviewConfigMu.RLock()
	override := voicePreviewStaticDir
	voicePreviewConfigMu.RUnlock()

	dirs := make([]string, 0, 4)
	add := func(p string) {
		p = strings.TrimSpace(p)
		if p != "" {
			dirs = append(dirs, p)
		}
	}
	if override != "" {
		add(override)
	}
	if env := strings.TrimSpace(os.Getenv(EnvWorkspaceVoicesDir)); env != "" {
		add(env)
	}
	add(filepath.Join("web", "public", "audio", "mowan", "workspace", "voices"))
	add(filepath.Join("web", "dist", "audio", "mowan", "workspace", "voices"))
	return dirs
}

func resolveVoiceCacheDir() string {
	voicePreviewConfigMu.RLock()
	override := voicePreviewCacheDir
	voicePreviewConfigMu.RUnlock()
	if override != "" {
		return override
	}
	if env := strings.TrimSpace(os.Getenv(EnvWorkspaceVoiceCacheDir)); env != "" {
		return env
	}
	return filepath.Join("data", "mowan-workspace", "voice-previews")
}

func resolveVoiceCDNBaseURL() string {
	voicePreviewConfigMu.RLock()
	override := voicePreviewCDNBase
	voicePreviewConfigMu.RUnlock()
	if override != "" {
		return override
	}
	return strings.TrimRight(strings.TrimSpace(os.Getenv(EnvWorkspaceVoiceCDNBaseURL)), "/")
}

func findPresetVoiceByID(voiceID string) (PresetVoiceItem, bool) {
	id := strings.TrimSpace(voiceID)
	for _, v := range PresetVoices {
		if v.ID == id {
			return v, true
		}
	}
	return PresetVoiceItem{}, false
}

func defaultVoicePreviewPhrase(voice PresetVoiceItem) string {
	lang := strings.ToLower(strings.TrimSpace(voice.Languages))
	var phrase string
	switch {
	case strings.Contains(lang, "日本語") || strings.Contains(lang, "japanese"):
		phrase = fmt.Sprintf("こんにちは、%sです。こちらは音声プレビューのサンプルです。", voice.Name)
	case strings.Contains(lang, "français") || strings.Contains(lang, "french"):
		phrase = fmt.Sprintf("Bonjour, je suis %s. Voici un extrait de ma voix.", voice.Name)
	case strings.Contains(lang, "english") && !strings.Contains(lang, "中文"):
		phrase = fmt.Sprintf("Hello, I'm %s. Here is a quick preview of my voice.", voice.Name)
	default:
		phrase = fmt.Sprintf("你好，我是%s，很高兴为你朗读这段音色试听示例。", voice.Name)
	}
	if utf8.RuneCountInString(phrase) > maxVoicePreviewRunes {
		runes := []rune(phrase)
		phrase = string(runes[:maxVoicePreviewRunes])
	}
	return phrase
}

func voiceCandidateBasenames(voice PresetVoiceItem) []string {
	names := []string{voice.ID}
	if up := strings.TrimSpace(voice.UpstreamVoiceID); up != "" && up != voice.ID && !strings.ContainsAny(up, `/\..`) {
		names = append(names, up)
	}
	return names
}

var supportedVoicePreviewExts = []struct {
	ext  string
	mime string
}{
	{ext: ".mp3", mime: "audio/mpeg"},
	{ext: ".wav", mime: "audio/wav"},
	{ext: ".ogg", mime: "audio/ogg"},
	{ext: ".m4a", mime: "audio/mp4"},
}

func sniffValidAudioBytes(data []byte, fallbackExt string) (contentType, ext string, ok bool) {
	if len(data) < minVoicePreviewBytes || len(data) > maxVoicePreviewBytes {
		return "", "", false
	}
	head := bytes.ToLower(bytes.TrimSpace(data[:min(len(data), 128)]))
	if bytes.HasPrefix(head, []byte("<!doctype")) || bytes.HasPrefix(head, []byte("<html")) || bytes.HasPrefix(head, []byte("{")) || bytes.HasPrefix(head, []byte("<svg")) {
		return "", "", false
	}
	detected := mimetype.Detect(data)
	mimeStr := ""
	if detected != nil {
		mimeStr = strings.ToLower(strings.TrimSpace(detected.String()))
		if base, _, cut := strings.Cut(mimeStr, ";"); cut {
			mimeStr = strings.TrimSpace(base)
		}
	}
	switch {
	case mimeStr == "audio/mpeg":
		return "audio/mpeg", ".mp3", true
	case mimeStr == "audio/wav" || mimeStr == "audio/x-wav" || mimeStr == "audio/vnd.wave":
		return "audio/wav", ".wav", true
	case mimeStr == "audio/ogg" || mimeStr == "application/ogg":
		return "audio/ogg", ".ogg", true
	case mimeStr == "audio/mp4" || mimeStr == "audio/x-m4a" || (mimeStr == "video/mp4" && fallbackExt == ".m4a"):
		return "audio/mp4", ".m4a", true
	case mimeStr == "audio/flac" || mimeStr == "audio/x-flac":
		return "audio/flac", ".flac", true
	}
	// Accept raw MP3 MPEG frames or RIFF/WAVE headers even on compact buffers.
	if looksLikeMP3(data) {
		return "audio/mpeg", ".mp3", true
	}
	if len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WAVE" {
		return "audio/wav", ".wav", true
	}
	return "", "", false
}

func readVoicePreviewFromDir(dir string, basenames []string, source string) (*ResolvedVoicePreview, bool) {
	if strings.TrimSpace(dir) == "" {
		return nil, false
	}
	absDir, err := filepath.Abs(dir)
	if err != nil {
		return nil, false
	}
	for _, base := range basenames {
		if base == "" || strings.ContainsAny(base, `/\`) || strings.Contains(base, "..") {
			continue
		}
		for _, item := range supportedVoicePreviewExts {
			candidate := filepath.Join(absDir, base+item.ext)
			rel, relErr := filepath.Rel(absDir, candidate)
			if relErr != nil || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
				continue
			}
			st, statErr := os.Stat(candidate)
			if statErr != nil || st.IsDir() || st.Size() < minVoicePreviewBytes || st.Size() > maxVoicePreviewBytes {
				continue
			}
			data, readErr := os.ReadFile(candidate)
			if readErr != nil {
				continue
			}
			mimeStr, ext, valid := sniffValidAudioBytes(data, item.ext)
			if !valid {
				continue
			}
			return &ResolvedVoicePreview{
				Data:        data,
				ContentType: mimeStr,
				Ext:         ext,
				ModTime:     st.ModTime(),
				Source:      source,
			}, true
		}
	}
	return nil, false
}

func statVoicePreviewExistsInDir(dir string, basenames []string) bool {
	if strings.TrimSpace(dir) == "" {
		return false
	}
	for _, base := range basenames {
		if base == "" || strings.ContainsAny(base, `/\`) || strings.Contains(base, "..") {
			continue
		}
		for _, item := range supportedVoicePreviewExts {
			st, err := os.Stat(filepath.Join(dir, base+item.ext))
			if err == nil && !st.IsDir() && st.Size() >= minVoicePreviewBytes && st.Size() <= maxVoicePreviewBytes {
				return true
			}
		}
	}
	return false
}

func persistVoicePreviewCache(cacheDir, voiceID, ext string, data []byte) {
	if strings.TrimSpace(cacheDir) == "" || len(data) == 0 {
		return
	}
	if ext == "" {
		ext = voicePreviewDefaultExt
	}
	if err := os.MkdirAll(cacheDir, 0o750); err != nil {
		return
	}
	target := filepath.Join(cacheDir, voiceID+ext)
	tmp, err := os.CreateTemp(cacheDir, voiceID+"-*.tmp")
	if err != nil {
		return
	}
	tmpPath := tmp.Name()
	if _, wErr := tmp.Write(data); wErr != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return
	}
	if cErr := tmp.Close(); cErr != nil {
		_ = os.Remove(tmpPath)
		return
	}
	if rErr := os.Rename(tmpPath, target); rErr != nil {
		_ = os.Remove(tmpPath)
	}
}

func fetchVoicePreviewFromCDN(ctx context.Context, cdnBase string, voice PresetVoiceItem) (*ResolvedVoicePreview, error) {
	parsedBase, err := url.Parse(cdnBase)
	if err != nil || (parsedBase.Scheme != "https" && parsedBase.Scheme != "http") || parsedBase.Host == "" {
		return nil, ErrVoicePreviewUnavailable
	}
	voicePreviewConfigMu.RLock()
	client := voicePreviewHTTP
	voicePreviewConfigMu.RUnlock()

	candidates := make([]string, 0, 4)
	for _, base := range voiceCandidateBasenames(voice) {
		candidates = append(candidates, cdnBase+"/"+url.PathEscape(base)+".mp3")
		candidates = append(candidates, cdnBase+"/"+url.PathEscape(base)+".wav")
	}
	for _, targetURL := range candidates {
		req, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
		if reqErr != nil {
			continue
		}
		resp, doErr := client.Do(req)
		if doErr != nil {
			continue
		}
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, maxVoicePreviewBytes+1))
		_ = resp.Body.Close()
		if readErr != nil || resp.StatusCode != http.StatusOK || len(body) > maxVoicePreviewBytes {
			continue
		}
		fallbackExt := filepath.Ext(targetURL)
		mimeStr, ext, valid := sniffValidAudioBytes(body, fallbackExt)
		if !valid {
			continue
		}
		return &ResolvedVoicePreview{
			Data:        body,
			ContentType: mimeStr,
			Ext:         ext,
			ModTime:     time.Now(),
			Source:      "cdn_cached",
		}, nil
	}
	return nil, ErrVoicePreviewUnavailable
}

// IsPresetVoicePreviewAvailable performs a fast, non-blocking check indicating whether
// a preset voice has a local static audio file, disk-cached clip, configured CDN base,
// or configured preview TTS synthesizer.
func IsPresetVoicePreviewAvailable(voice PresetVoiceItem) bool {
	basenames := voiceCandidateBasenames(voice)
	for _, dir := range resolveVoiceStaticDirs() {
		if statVoicePreviewExistsInDir(dir, basenames) {
			return true
		}
	}
	if statVoicePreviewExistsInDir(resolveVoiceCacheDir(), basenames) {
		return true
	}
	if resolveVoiceCDNBaseURL() != "" {
		return true
	}
	if getExecutors().VoicePreviewTTS != nil && strings.TrimSpace(os.Getenv(EnvWorkspaceVoicePreviewModel)) != "" {
		return true
	}
	return false
}

// ResolvePresetVoicePreview resolves a real human audio clip for a preset voice using the
// reference-aligned static-first architecture (W-42):
//  1. Local pre-provisioned static audio directory (`web/public/audio/mowan/workspace/voices/<id>.mp3|wav`)
//  2. Server persistent disk cache (`data/mowan-workspace/voice-previews/<id>.mp3|wav`)
//  3. Optional admin-configured static CDN base URL (`MOWAN_WORKSPACE_VOICE_CDN_BASE_URL`) -> persisted to disk cache
//  4. Optional first-time upstream TTS synthesis (`VoicePreviewTTS` executor) -> persisted to disk cache
//  5. Clean ErrVoicePreviewUnavailable error (NEVER synthetic sine-wave tones!)
func ResolvePresetVoicePreview(ctx context.Context, voice PresetVoiceItem) (*ResolvedVoicePreview, error) {
	basenames := voiceCandidateBasenames(voice)

	// Priority 1: Local pre-provisioned static human voice directory
	for _, dir := range resolveVoiceStaticDirs() {
		if sample, ok := readVoicePreviewFromDir(dir, basenames, "static"); ok {
			return sample, nil
		}
	}

	// Priority 2: Server persistent disk cache
	cacheDir := resolveVoiceCacheDir()
	if sample, ok := readVoicePreviewFromDir(cacheDir, basenames, "cache"); ok {
		return sample, nil
	}

	// Deduplicate concurrent remote CDN fetches / first-time TTS syntheses per voice_id.
	voicePreviewFlightMu.Lock()
	if inFlight, ok := voicePreviewFlights[voice.ID]; ok {
		voicePreviewFlightMu.Unlock()
		select {
		case <-inFlight.done:
			return inFlight.res, inFlight.err
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	call := &voicePreviewCall{done: make(chan struct{})}
	voicePreviewFlights[voice.ID] = call
	voicePreviewFlightMu.Unlock()

	defer func() {
		voicePreviewFlightMu.Lock()
		delete(voicePreviewFlights, voice.ID)
		voicePreviewFlightMu.Unlock()
		close(call.done)
	}()

	// Priority 3: Optional configured static CDN base URL -> cache permanently on disk
	if cdnBase := resolveVoiceCDNBaseURL(); cdnBase != "" {
		if sample, err := fetchVoicePreviewFromCDN(ctx, cdnBase, voice); err == nil && sample != nil {
			persistVoicePreviewCache(cacheDir, voice.ID, sample.Ext, sample.Data)
			call.res = sample
			return sample, nil
		}
	}

	// Priority 4: Optional first-time upstream TTS synthesis -> cache permanently on disk
	if ttsPreviewFn := getExecutors().VoicePreviewTTS; ttsPreviewFn != nil {
		res, err := ttsPreviewFn(ctx, VoicePreviewTTSRequest{
			VoiceID:         voice.ID,
			UpstreamVoiceID: voice.UpstreamVoiceID,
			VoiceName:       voice.Name,
			Gender:          voice.Gender,
			Languages:       voice.Languages,
			Text:            defaultVoicePreviewPhrase(voice),
			OutputFormat:    "mp3",
		})
		if err == nil && res != nil && len(res.AudioBytes) > 0 {
			fallbackExt := ".mp3"
			if strings.Contains(strings.ToLower(res.ContentType), "wav") {
				fallbackExt = ".wav"
			} else if strings.Contains(strings.ToLower(res.ContentType), "ogg") {
				fallbackExt = ".ogg"
			}
			if mimeStr, ext, valid := sniffValidAudioBytes(res.AudioBytes, fallbackExt); valid {
				sample := &ResolvedVoicePreview{
					Data:        res.AudioBytes,
					ContentType: mimeStr,
					Ext:         ext,
					ModTime:     time.Now(),
					Source:      "tts_cached",
				}
				persistVoicePreviewCache(cacheDir, voice.ID, ext, res.AudioBytes)
				call.res = sample
				return sample, nil
			}
		}
	}

	call.err = ErrVoicePreviewUnavailable
	return nil, ErrVoicePreviewUnavailable
}
