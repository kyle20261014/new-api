package mediaworker

import (
	"math"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// Hard security, resource, and billing-alignment bounds (spec A10 & billing.md).
const (
	MaxImageInputBytes int64 = 20 * 1024 * 1024  // 20 MiB
	MaxAudioInputBytes int64 = 50 * 1024 * 1024  // 50 MiB
	MaxVideoInputBytes int64 = 300 * 1024 * 1024 // 300 MiB

	MaxVideoDurationSec   = 3600.0 // 1 hour cap
	MaxGifDurationSec     = 60.0   // 60 seconds cap
	MaxReverseDurationSec = 120.0  // 2 minutes cap (reverse buffers frames in RAM)

	MinImageDim = 16
	MaxImageDim = 8192
	MaxGifWidth = 1280
	MinGifFPS   = 5
	MaxGifFPS   = 24

	MinSpeedFactor = 0.25
	MaxSpeedFactor = 4.0

	MinVolumeFactor = 0.0
	MaxVolumeFactor = 5.0
	MinGainDB       = -30.0
	MaxGainDB       = 20.0

	MinJoinInputs = 2
	MaxJoinInputs = 10

	MinQuality = 1
	MaxQuality = 100
)

type OperationCategory string

const (
	CategoryProbe OperationCategory = "probe"
	CategoryImage OperationCategory = "image"
	CategoryVideo OperationCategory = "video"
	CategoryAudio OperationCategory = "audio"
)

type ParamFieldSpec struct {
	Name        string   `json:"name"`
	Type        string   `json:"type"` // number | integer | string | boolean | enum
	Required    bool     `json:"required"`
	Default     any      `json:"default,omitempty"`
	Min         *float64 `json:"min,omitempty"`
	Max         *float64 `json:"max,omitempty"`
	Options     []string `json:"options,omitempty"`
	Description string   `json:"description"`
}

type OperationSpec struct {
	ID            string            `json:"id"`
	Category      OperationCategory `json:"category"`
	InputMedia    string            `json:"input_media"` // any | image | video | audio
	SecondaryType string            `json:"secondary_type,omitempty"`
	MinInputs     int               `json:"min_inputs"`
	MaxInputs     int               `json:"max_inputs"`
	OutputMedia   string            `json:"output_media"` // info | image | video | audio
	ClientCanvas  bool              `json:"client_canvas"`
	Params        []ParamFieldSpec  `json:"params"`
}

func fptr(v float64) *float64 { return &v }

var allOperations = []OperationSpec{
	// ① Probe (1)
	{
		ID: "query", Category: CategoryProbe, InputMedia: "any", MinInputs: 1, MaxInputs: 1, OutputMedia: "info",
		Params: []ParamFieldSpec{},
	},
	// ②-⑦ Image Operations (6)
	{
		ID: "convert", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg", "webp", "gif"}, Description: "Target image format"},
			{Name: "quality", Type: "integer", Required: false, Default: 90, Min: fptr(MinQuality), Max: fptr(MaxQuality), Description: "Encoding quality (1-100)"},
		},
	},
	{
		ID: "compress", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "quality", Type: "integer", Required: false, Default: 75, Min: fptr(MinQuality), Max: fptr(MaxQuality), Description: "Compression quality (1-100)"},
			{Name: "format", Type: "enum", Required: false, Default: "jpeg", Options: []string{"jpeg", "webp", "png"}, Description: "Output format"},
			{Name: "max_width", Type: "integer", Required: false, Min: fptr(MinImageDim), Max: fptr(MaxImageDim), Description: "Optional maximum width"},
		},
	},
	{
		ID: "resize", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "width", Type: "integer", Required: false, Default: 1024, Min: fptr(MinImageDim), Max: fptr(MaxImageDim), Description: "Target width (16-8192)"},
			{Name: "height", Type: "integer", Required: false, Min: fptr(MinImageDim), Max: fptr(MaxImageDim), Description: "Target height (16-8192)"},
			{Name: "keep_aspect", Type: "boolean", Required: false, Default: true, Description: "Preserve aspect ratio"},
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg", "webp"}, Description: "Output format"},
		},
	},
	{
		ID: "crop", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "x", Type: "integer", Required: true, Default: 0, Min: fptr(0), Max: fptr(MaxImageDim), Description: "Crop X offset"},
			{Name: "y", Type: "integer", Required: true, Default: 0, Min: fptr(0), Max: fptr(MaxImageDim), Description: "Crop Y offset"},
			{Name: "width", Type: "integer", Required: true, Min: fptr(1), Max: fptr(MaxImageDim), Description: "Crop width"},
			{Name: "height", Type: "integer", Required: true, Min: fptr(1), Max: fptr(MaxImageDim), Description: "Crop height"},
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg", "webp"}, Description: "Output format"},
		},
	},
	{
		ID: "rotate", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "degrees", Type: "number", Required: true, Default: 90, Min: fptr(-360), Max: fptr(360), Description: "Rotation angle in degrees (90/180/270 or custom)"},
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg", "webp"}, Description: "Output format"},
		},
	},
	{
		ID: "flip", Category: CategoryImage, InputMedia: "image", MinInputs: 1, MaxInputs: 1, OutputMedia: "image", ClientCanvas: true,
		Params: []ParamFieldSpec{
			{Name: "direction", Type: "enum", Required: true, Default: "horizontal", Options: []string{"horizontal", "vertical", "both"}, Description: "Flip direction"},
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg", "webp"}, Description: "Output format"},
		},
	},
	// ⑧-⑰ Video Operations (10)
	{
		ID: "trim", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "video",
		Params: []ParamFieldSpec{
			{Name: "start_sec", Type: "number", Required: true, Default: 0, Min: fptr(0), Max: fptr(MaxVideoDurationSec), Description: "Start timestamp in seconds"},
			{Name: "end_sec", Type: "number", Required: true, Default: 5, Min: fptr(0.1), Max: fptr(MaxVideoDurationSec), Description: "End timestamp in seconds"},
		},
	},
	{
		ID: "gif", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "image",
		Params: []ParamFieldSpec{
			{Name: "start_sec", Type: "number", Required: false, Default: 0, Min: fptr(0), Max: fptr(MaxVideoDurationSec), Description: "Start timestamp in seconds"},
			{Name: "duration_sec", Type: "number", Required: false, Default: 5, Min: fptr(0.2), Max: fptr(MaxGifDurationSec), Description: "GIF duration (<=60s)"},
			{Name: "fps", Type: "integer", Required: false, Default: 12, Min: fptr(MinGifFPS), Max: fptr(MaxGifFPS), Description: "Frame rate (5-24 fps)"},
			{Name: "width", Type: "integer", Required: false, Default: 480, Min: fptr(MinImageDim), Max: fptr(MaxGifWidth), Description: "Output width (<=1280px)"},
		},
	},
	{
		ID: "extract", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "audio",
		Params: []ParamFieldSpec{
			{Name: "format", Type: "enum", Required: false, Default: "mp3", Options: []string{"mp3", "wav", "aac"}, Description: "Audio output format"},
		},
	},
	{
		ID: "mute", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "video",
		Params: []ParamFieldSpec{},
	},
	{
		ID: "dub", Category: CategoryVideo, InputMedia: "video", SecondaryType: "audio", MinInputs: 2, MaxInputs: 2, OutputMedia: "video",
		Params: []ParamFieldSpec{
			{Name: "mode", Type: "enum", Required: false, Default: "replace", Options: []string{"replace", "mix"}, Description: "Replace original audio or mix voiceover"},
			{Name: "dub_volume", Type: "number", Required: false, Default: 1.0, Min: fptr(MinVolumeFactor), Max: fptr(MaxVolumeFactor), Description: "Voiceover volume multiplier (0.0-5.0)"},
			{Name: "original_volume", Type: "number", Required: false, Default: 0.3, Min: fptr(MinVolumeFactor), Max: fptr(MaxVolumeFactor), Description: "Original audio volume when mixing (0.0-5.0)"},
		},
	},
	{
		ID: "bgm", Category: CategoryVideo, InputMedia: "video", SecondaryType: "audio", MinInputs: 2, MaxInputs: 2, OutputMedia: "video",
		Params: []ParamFieldSpec{
			{Name: "bgm_volume", Type: "number", Required: false, Default: 0.3, Min: fptr(MinVolumeFactor), Max: fptr(MaxVolumeFactor), Description: "BGM volume multiplier (0.0-5.0)"},
			{Name: "original_volume", Type: "number", Required: false, Default: 1.0, Min: fptr(MinVolumeFactor), Max: fptr(MaxVolumeFactor), Description: "Original audio volume multiplier (0.0-5.0)"},
		},
	},
	{
		ID: "speed", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "video",
		Params: []ParamFieldSpec{
			{Name: "speed", Type: "number", Required: true, Default: 1.5, Min: fptr(MinSpeedFactor), Max: fptr(MaxSpeedFactor), Description: "Playback speed factor (0.25-4.0)"},
		},
	},
	{
		ID: "join", Category: CategoryVideo, InputMedia: "video", MinInputs: MinJoinInputs, MaxInputs: MaxJoinInputs, OutputMedia: "video",
		Params: []ParamFieldSpec{},
	},
	{
		ID: "screenshot", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "image",
		Params: []ParamFieldSpec{
			{Name: "timestamp_sec", Type: "number", Required: false, Default: 0, Min: fptr(0), Max: fptr(MaxVideoDurationSec), Description: "Capture timestamp in seconds"},
			{Name: "format", Type: "enum", Required: false, Default: "png", Options: []string{"png", "jpeg"}, Description: "Image format"},
		},
	},
	{
		ID: "reverse", Category: CategoryVideo, InputMedia: "video", MinInputs: 1, MaxInputs: 1, OutputMedia: "video",
		Params: []ParamFieldSpec{},
	},
	// ⑱ Audio Operation (1)
	{
		ID: "volume", Category: CategoryAudio, InputMedia: "audio", MinInputs: 1, MaxInputs: 1, OutputMedia: "audio",
		Params: []ParamFieldSpec{
			{Name: "volume", Type: "number", Required: false, Default: 1.0, Min: fptr(MinVolumeFactor), Max: fptr(MaxVolumeFactor), Description: "Linear volume factor (0.0-5.0)"},
			{Name: "gain_db", Type: "number", Required: false, Min: fptr(MinGainDB), Max: fptr(MaxGainDB), Description: "Optional gain in dB (-30 to +20)"},
			{Name: "format", Type: "enum", Required: false, Default: "mp3", Options: []string{"mp3", "wav", "ogg"}, Description: "Output audio format"},
		},
	},
}

var operationByID = func() map[string]OperationSpec {
	m := make(map[string]OperationSpec, len(allOperations))
	for _, op := range allOperations {
		m[op.ID] = op
	}
	return m
}()

func ListOperations() []OperationSpec {
	out := make([]OperationSpec, len(allOperations))
	copy(out, allOperations)
	return out
}

func GetOperationSpec(op string) (OperationSpec, bool) {
	spec, ok := operationByID[strings.ToLower(strings.TrimSpace(op))]
	return spec, ok
}

// OperationParams captures strictly typed parameters for all 18 media operations.
type OperationParams struct {
	Format         string   `json:"format,omitempty"`
	Quality        *int     `json:"quality,omitempty"`
	Width          *int     `json:"width,omitempty"`
	Height         *int     `json:"height,omitempty"`
	MaxWidth       *int     `json:"max_width,omitempty"`
	KeepAspect     *bool    `json:"keep_aspect,omitempty"`
	X              *int     `json:"x,omitempty"`
	Y              *int     `json:"y,omitempty"`
	Degrees        *float64 `json:"degrees,omitempty"`
	Direction      string   `json:"direction,omitempty"`
	StartSec       *float64 `json:"start_sec,omitempty"`
	EndSec         *float64 `json:"end_sec,omitempty"`
	DurationSec    *float64 `json:"duration_sec,omitempty"`
	TimestampSec   *float64 `json:"timestamp_sec,omitempty"`
	FPS            *int     `json:"fps,omitempty"`
	Mode           string   `json:"mode,omitempty"`
	DubVolume      *float64 `json:"dub_volume,omitempty"`
	BGMVolume      *float64 `json:"bgm_volume,omitempty"`
	OriginalVolume *float64 `json:"original_volume,omitempty"`
	Speed          *float64 `json:"speed,omitempty"`
	Volume         *float64 `json:"volume,omitempty"`
	GainDB         *float64 `json:"gain_db,omitempty"`
}

// MediaProbeResult holds normalized, bounds-checked ffprobe metadata.
type MediaProbeResult struct {
	FormatName    string  `json:"format_name"`
	DurationSec   float64 `json:"duration_sec"`
	DurationMS    int     `json:"duration_ms"`
	SizeBytes     int64   `json:"size_bytes"`
	BitRate       int64   `json:"bit_rate"`
	Width         int     `json:"width,omitempty"`
	Height        int     `json:"height,omitempty"`
	FPS           float64 `json:"fps,omitempty"`
	VideoCodec    string  `json:"video_codec,omitempty"`
	AudioCodec    string  `json:"audio_codec,omitempty"`
	AudioChannels int     `json:"audio_channels,omitempty"`
	SampleRate    int     `json:"sample_rate,omitempty"`
	HasVideo      bool    `json:"has_video"`
	HasAudio      bool    `json:"has_audio"`
	MediaType     string  `json:"media_type"` // image | video | audio | unknown
	Clamped       bool    `json:"clamped,omitempty"`
}

// SaturateMediaDuration validates media durations from user parameters or ffprobe headers
// per billing.md saturation invariants: rejects NaN/Inf/negative and caps absurd durations.
func SaturateMediaDuration(raw float64, maxAllowed float64) (float64, int, bool, error) {
	if math.IsNaN(raw) || math.IsInf(raw, 0) {
		return 0, 0, false, common.NewMessage("Media duration must be a finite number")
	}
	if raw < 0 {
		return 0, 0, false, common.NewMessage("Media duration cannot be negative")
	}
	clamped := false
	val := raw
	if maxAllowed > 0 && val > maxAllowed {
		return 0, 0, true, msgf("Media duration exceeds maximum allowed limit (%.0fs)", maxAllowed)
	}
	ms, clamp := common.QuotaFromFloatChecked(val * 1000.0)
	if clamp != nil {
		clamped = true
	}
	return val, ms, clamped, nil
}

// SaturateMediaDimension validates image/video pixel dimensions strictly within [minDim, maxDim].
func SaturateMediaDimension(val, minDim, maxDim int, fieldName string) (int, error) {
	if val < minDim || val > maxDim {
		return 0, msgf("%s must be between %d and %d pixels", fieldName, minDim, maxDim)
	}
	return val, nil
}

func validateFiniteRange(val float64, minVal, maxVal float64, label string) error {
	if math.IsNaN(val) || math.IsInf(val, 0) {
		return msgf("%s must be a finite number", label)
	}
	if val < minVal || val > maxVal {
		return msgf("%s must be between %.2f and %.2f", label, minVal, maxVal)
	}
	return nil
}

func ValidateSourceOrigin(origin string) string {
	switch strings.ToLower(strings.TrimSpace(origin)) {
	case SourceOriginUpload, SourceOriginAsset, SourceOriginGeneration, SourceOriginChatAttachment, SourceOriginChatGenerated:
		return strings.ToLower(strings.TrimSpace(origin))
	default:
		return SourceOriginUpload
	}
}

// ValidateOperationRequest checks operation name, input cardinality, and all numeric/enum bounds.
// When primaryProbe is provided, it also checks source-dependent invariants (crop within bounds,
// trim/screenshot within duration, reverse duration <= 120s, extract has audio).
func ValidateOperationRequest(op string, params *OperationParams, inputCount int, primaryProbe *MediaProbeResult) (OperationSpec, error) {
	spec, ok := GetOperationSpec(op)
	if !ok {
		return OperationSpec{}, msgf("Unsupported media operation: %s", op)
	}
	if inputCount < spec.MinInputs || inputCount > spec.MaxInputs {
		return OperationSpec{}, msgf("Operation %s requires between %d and %d input file(s)", spec.ID, spec.MinInputs, spec.MaxInputs)
	}
	if params == nil {
		params = &OperationParams{}
	}

	switch spec.ID {
	case "query", "mute", "join":
		// Validate video duration bound if probed
		if primaryProbe != nil && primaryProbe.DurationSec > MaxVideoDurationSec {
			return OperationSpec{}, msgf("Media duration exceeds maximum allowed limit (%.0fs)", MaxVideoDurationSec)
		}

	case "convert":
		fmtName := normalizeImageFormat(params.Format, "png")
		if !slices.Contains([]string{"png", "jpeg", "webp", "gif"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image target format: %s", params.Format)
		}
		params.Format = fmtName
		q := 90
		if params.Quality != nil {
			q = *params.Quality
		}
		if q < MinQuality || q > MaxQuality {
			return OperationSpec{}, msgf("Quality must be between %d and %d", MinQuality, MaxQuality)
		}
		params.Quality = &q

	case "compress":
		fmtName := normalizeImageFormat(params.Format, "jpeg")
		if !slices.Contains([]string{"jpeg", "webp", "png"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image compression format: %s", params.Format)
		}
		params.Format = fmtName
		q := 75
		if params.Quality != nil {
			q = *params.Quality
		}
		if q < MinQuality || q > MaxQuality {
			return OperationSpec{}, msgf("Quality must be between %d and %d", MinQuality, MaxQuality)
		}
		params.Quality = &q
		if params.MaxWidth != nil {
			if _, err := SaturateMediaDimension(*params.MaxWidth, MinImageDim, MaxImageDim, "max_width"); err != nil {
				return OperationSpec{}, err
			}
		}

	case "resize":
		fmtName := normalizeImageFormat(params.Format, "png")
		if !slices.Contains([]string{"png", "jpeg", "webp"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image output format: %s", params.Format)
		}
		params.Format = fmtName
		if params.Width == nil && params.Height == nil {
			return OperationSpec{}, common.NewMessage("Resize requires width or height")
		}
		if params.Width != nil {
			if _, err := SaturateMediaDimension(*params.Width, MinImageDim, MaxImageDim, "width"); err != nil {
				return OperationSpec{}, err
			}
		}
		if params.Height != nil {
			if _, err := SaturateMediaDimension(*params.Height, MinImageDim, MaxImageDim, "height"); err != nil {
				return OperationSpec{}, err
			}
		}
		if params.KeepAspect == nil {
			t := true
			params.KeepAspect = &t
		}

	case "crop":
		fmtName := normalizeImageFormat(params.Format, "png")
		if !slices.Contains([]string{"png", "jpeg", "webp"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image output format: %s", params.Format)
		}
		params.Format = fmtName
		x := 0
		y := 0
		if params.X != nil {
			x = *params.X
		}
		if params.Y != nil {
			y = *params.Y
		}
		if x < 0 || y < 0 || x > MaxImageDim || y > MaxImageDim {
			return OperationSpec{}, msgf("Crop coordinates x and y must be non-negative and within %d pixels", MaxImageDim)
		}
		if params.Width == nil || params.Height == nil {
			return OperationSpec{}, common.NewMessage("Crop requires positive width and height")
		}
		if _, err := SaturateMediaDimension(*params.Width, 1, MaxImageDim, "crop width"); err != nil {
			return OperationSpec{}, err
		}
		if _, err := SaturateMediaDimension(*params.Height, 1, MaxImageDim, "crop height"); err != nil {
			return OperationSpec{}, err
		}
		if primaryProbe != nil && primaryProbe.Width > 0 && primaryProbe.Height > 0 {
			if x+*params.Width > primaryProbe.Width || y+*params.Height > primaryProbe.Height {
				return OperationSpec{}, msgf("Crop region (%d,%d,%dx%d) exceeds source image dimensions (%dx%d)",
					x, y, *params.Width, *params.Height, primaryProbe.Width, primaryProbe.Height)
			}
		}
		params.X = &x
		params.Y = &y

	case "rotate":
		fmtName := normalizeImageFormat(params.Format, "png")
		if !slices.Contains([]string{"png", "jpeg", "webp"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image output format: %s", params.Format)
		}
		params.Format = fmtName
		deg := 90.0
		if params.Degrees != nil {
			deg = *params.Degrees
		}
		if err := validateFiniteRange(deg, -360, 360, "degrees"); err != nil {
			return OperationSpec{}, err
		}
		params.Degrees = &deg

	case "flip":
		fmtName := normalizeImageFormat(params.Format, "png")
		if !slices.Contains([]string{"png", "jpeg", "webp"}, fmtName) {
			return OperationSpec{}, msgf("Unsupported image output format: %s", params.Format)
		}
		params.Format = fmtName
		dir := strings.ToLower(strings.TrimSpace(params.Direction))
		if dir == "" {
			dir = "horizontal"
		}
		if !slices.Contains([]string{"horizontal", "vertical", "both"}, dir) {
			return OperationSpec{}, common.NewMessage("Flip direction must be horizontal, vertical, or both")
		}
		params.Direction = dir

	case "trim":
		start := 0.0
		if params.StartSec != nil {
			start = *params.StartSec
		}
		if params.EndSec == nil {
			return OperationSpec{}, common.NewMessage("Trim requires end_sec")
		}
		end := *params.EndSec
		if err := validateFiniteRange(start, 0, MaxVideoDurationSec, "start_sec"); err != nil {
			return OperationSpec{}, err
		}
		if err := validateFiniteRange(end, 0.05, MaxVideoDurationSec, "end_sec"); err != nil {
			return OperationSpec{}, err
		}
		if end <= start {
			return OperationSpec{}, common.NewMessage("end_sec must be strictly greater than start_sec")
		}
		if primaryProbe != nil && primaryProbe.DurationSec > 0 {
			if primaryProbe.DurationSec > MaxVideoDurationSec {
				return OperationSpec{}, msgf("Video duration exceeds maximum allowed limit (%.0fs)", MaxVideoDurationSec)
			}
			if start >= primaryProbe.DurationSec {
				return OperationSpec{}, msgf("start_sec exceeds video duration (%.2fs)", primaryProbe.DurationSec)
			}
			if end > primaryProbe.DurationSec+0.25 {
				return OperationSpec{}, msgf("end_sec exceeds video duration (%.2fs)", primaryProbe.DurationSec)
			}
			if end > primaryProbe.DurationSec {
				end = primaryProbe.DurationSec
			}
		}
		params.StartSec = &start
		params.EndSec = &end

	case "gif":
		start := 0.0
		if params.StartSec != nil {
			start = *params.StartSec
		}
		dur := 5.0
		if params.DurationSec != nil {
			dur = *params.DurationSec
		}
		fps := 12
		if params.FPS != nil {
			fps = *params.FPS
		}
		width := 480
		if params.Width != nil {
			width = *params.Width
		}
		if err := validateFiniteRange(start, 0, MaxVideoDurationSec, "start_sec"); err != nil {
			return OperationSpec{}, err
		}
		if err := validateFiniteRange(dur, 0.1, MaxGifDurationSec, "duration_sec"); err != nil {
			return OperationSpec{}, err
		}
		if fps < MinGifFPS || fps > MaxGifFPS {
			return OperationSpec{}, msgf("GIF fps must be between %d and %d", MinGifFPS, MaxGifFPS)
		}
		if _, err := SaturateMediaDimension(width, MinImageDim, MaxGifWidth, "GIF width"); err != nil {
			return OperationSpec{}, err
		}
		if primaryProbe != nil && primaryProbe.DurationSec > 0 && start >= primaryProbe.DurationSec {
			return OperationSpec{}, common.NewMessage("start_sec exceeds video duration")
		}
		params.StartSec = &start
		params.DurationSec = &dur
		params.FPS = &fps
		params.Width = &width

	case "extract":
		fmtName := strings.ToLower(strings.TrimSpace(params.Format))
		if fmtName == "" {
			fmtName = "mp3"
		}
		if !slices.Contains([]string{"mp3", "wav", "aac"}, fmtName) {
			return OperationSpec{}, common.NewMessage("Extract audio format must be mp3, wav, or aac")
		}
		params.Format = fmtName
		if primaryProbe != nil && !primaryProbe.HasAudio {
			return OperationSpec{}, common.NewMessage("Source video does not contain an audio track")
		}

	case "dub":
		mode := strings.ToLower(strings.TrimSpace(params.Mode))
		if mode == "" {
			mode = "replace"
		}
		if mode != "replace" && mode != "mix" {
			return OperationSpec{}, common.NewMessage("Dub mode must be replace or mix")
		}
		params.Mode = mode
		dubVol := 1.0
		if params.DubVolume != nil {
			dubVol = *params.DubVolume
		}
		if err := validateFiniteRange(dubVol, MinVolumeFactor, MaxVolumeFactor, "dub_volume"); err != nil {
			return OperationSpec{}, err
		}
		origVol := 0.3
		if params.OriginalVolume != nil {
			origVol = *params.OriginalVolume
		}
		if err := validateFiniteRange(origVol, MinVolumeFactor, MaxVolumeFactor, "original_volume"); err != nil {
			return OperationSpec{}, err
		}
		params.DubVolume = &dubVol
		params.OriginalVolume = &origVol

	case "bgm":
		bgmVol := 0.3
		if params.BGMVolume != nil {
			bgmVol = *params.BGMVolume
		}
		if err := validateFiniteRange(bgmVol, MinVolumeFactor, MaxVolumeFactor, "bgm_volume"); err != nil {
			return OperationSpec{}, err
		}
		origVol := 1.0
		if params.OriginalVolume != nil {
			origVol = *params.OriginalVolume
		}
		if err := validateFiniteRange(origVol, MinVolumeFactor, MaxVolumeFactor, "original_volume"); err != nil {
			return OperationSpec{}, err
		}
		params.BGMVolume = &bgmVol
		params.OriginalVolume = &origVol

	case "speed":
		spd := 1.5
		if params.Speed != nil {
			spd = *params.Speed
		}
		if err := validateFiniteRange(spd, MinSpeedFactor, MaxSpeedFactor, "speed"); err != nil {
			return OperationSpec{}, err
		}
		params.Speed = &spd

	case "screenshot":
		ts := 0.0
		if params.TimestampSec != nil {
			ts = *params.TimestampSec
		}
		if err := validateFiniteRange(ts, 0, MaxVideoDurationSec, "timestamp_sec"); err != nil {
			return OperationSpec{}, err
		}
		if primaryProbe != nil && primaryProbe.DurationSec > 0 && ts > primaryProbe.DurationSec+0.25 {
			return OperationSpec{}, msgf("timestamp_sec exceeds video duration (%.2fs)", primaryProbe.DurationSec)
		}
		fmtName := normalizeImageFormat(params.Format, "png")
		if fmtName != "png" && fmtName != "jpeg" {
			return OperationSpec{}, common.NewMessage("Screenshot format must be png or jpeg")
		}
		params.TimestampSec = &ts
		params.Format = fmtName

	case "reverse":
		if primaryProbe != nil && primaryProbe.DurationSec > MaxReverseDurationSec {
			return OperationSpec{}, msgf("Reverse video duration cannot exceed %.0f seconds", MaxReverseDurationSec)
		}

	case "volume":
		fmtName := strings.ToLower(strings.TrimSpace(params.Format))
		if fmtName == "" {
			fmtName = "mp3"
		}
		if !slices.Contains([]string{"mp3", "wav", "ogg"}, fmtName) {
			return OperationSpec{}, common.NewMessage("Audio output format must be mp3, wav, or ogg")
		}
		params.Format = fmtName
		if params.GainDB != nil {
			if err := validateFiniteRange(*params.GainDB, MinGainDB, MaxGainDB, "gain_db"); err != nil {
				return OperationSpec{}, err
			}
		} else {
			vol := 1.0
			if params.Volume != nil {
				vol = *params.Volume
			}
			if err := validateFiniteRange(vol, MinVolumeFactor, MaxVolumeFactor, "volume"); err != nil {
				return OperationSpec{}, err
			}
			params.Volume = &vol
		}
	}

	return spec, nil
}

func normalizeImageFormat(raw, fallback string) string {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if trimmed == "" {
		return fallback
	}
	if trimmed == "jpg" || trimmed == "image/jpeg" {
		return "jpeg"
	}
	if strings.HasPrefix(trimmed, "image/") {
		return strings.TrimPrefix(trimmed, "image/")
	}
	return trimmed
}
