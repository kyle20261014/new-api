package mediaworker

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const ProtocolWhitelist = "file,pipe"

var forbiddenPathSchemes = []string{
	"http://", "https://", "ftp://", "ftps://", "rtmp://", "rtsp://",
	"concat:", "file:", "pipe:", "subfile:", "crypto:", "data:", "tcp:", "udp:", "hls:",
}

// ValidateManagedPath enforces that every path passed to ffmpeg/ffprobe is a plain
// local filesystem path strictly contained inside managedRoot (zero URI schemes,
// zero path traversal, zero external network probing).
func ValidateManagedPath(managedRoot, targetPath string) (string, error) {
	trimmed := strings.TrimSpace(targetPath)
	if trimmed == "" {
		return "", common.NewMessage("Media file path cannot be empty")
	}
	if strings.ContainsAny(trimmed, "\x00\r\n") {
		return "", common.NewMessage("Invalid characters in media path")
	}
	lower := strings.ToLower(trimmed)
	for _, scheme := range forbiddenPathSchemes {
		if strings.HasPrefix(lower, scheme) {
			return "", common.NewMessage("Disallowed media protocol scheme in path")
		}
	}
	if strings.HasPrefix(trimmed, "-") {
		return "", common.NewMessage("Media path cannot start with option flag prefix")
	}

	absRoot, err := filepath.Abs(managedRoot)
	if err != nil {
		return "", fmt.Errorf("resolve managed root: %w", err)
	}
	absTarget, err := filepath.Abs(trimmed)
	if err != nil {
		return "", fmt.Errorf("resolve media path: %w", err)
	}
	rel, err := filepath.Rel(absRoot, absTarget)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) || filepath.IsAbs(rel) {
		return "", common.NewMessage("Media path escapes managed workspace root")
	}
	return absTarget, nil
}

type FFmpegRunner struct {
	FFmpegBin   string
	FFprobeBin  string
	ManagedRoot string
}

func NewFFmpegRunner(managedRoot string) *FFmpegRunner {
	ff := strings.TrimSpace(os.Getenv("MOWAN_FFMPEG_BIN"))
	if ff == "" {
		ff = "ffmpeg"
	}
	fp := strings.TrimSpace(os.Getenv("MOWAN_FFPROBE_BIN"))
	if fp == "" {
		fp = "ffprobe"
	}
	return &FFmpegRunner{
		FFmpegBin:   ff,
		FFprobeBin:  fp,
		ManagedRoot: managedRoot,
	}
}

func (r *FFmpegRunner) runCmd(ctx context.Context, bin string, args []string) ([]byte, []byte, error) {
	cmd := exec.CommandContext(ctx, bin, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return stdout.Bytes(), stderr.Bytes(), common.NewMessage("Media processing timed out")
		}
		if errors.Is(ctx.Err(), context.Canceled) {
			return stdout.Bytes(), stderr.Bytes(), common.NewMessage("Media processing was cancelled")
		}
		errSnippet := strings.TrimSpace(stderr.String())
		if len(errSnippet) > 320 {
			errSnippet = errSnippet[len(errSnippet)-320:]
		}
		return stdout.Bytes(), stderr.Bytes(), fmt.Errorf("%s failed: %w (%s)", bin, err, errSnippet)
	}
	return stdout.Bytes(), stderr.Bytes(), nil
}

type ffprobeJSON struct {
	Format struct {
		FormatName string `json:"format_name"`
		Duration   string `json:"duration"`
		Size       string `json:"size"`
		BitRate    string `json:"bit_rate"`
	} `json:"format"`
	Streams []struct {
		CodecType    string `json:"codec_type"`
		CodecName    string `json:"codec_name"`
		Width        int    `json:"width"`
		Height       int    `json:"height"`
		AvgFrameRate string `json:"avg_frame_rate"`
		RFrameRate   string `json:"r_frame_rate"`
		Channels     int    `json:"channels"`
		SampleRate   string `json:"sample_rate"`
		Duration     string `json:"duration"`
	} `json:"streams"`
}

// Probe runs ffprobe with explicit `-protocol_whitelist file,pipe` and strictly validates
// path confinement + saturated duration/dimension bounds.
func (r *FFmpegRunner) Probe(ctx context.Context, inputPath string) (*MediaProbeResult, error) {
	safeIn, err := ValidateManagedPath(r.ManagedRoot, inputPath)
	if err != nil {
		return nil, err
	}
	args := []string{
		"-v", "quiet",
		"-protocol_whitelist", ProtocolWhitelist,
		"-print_format", "json",
		"-show_format",
		"-show_streams",
		safeIn,
	}
	stdout, _, err := r.runCmd(ctx, r.FFprobeBin, args)
	if err != nil {
		return nil, msgf("Failed to inspect media metadata: %s", err.Error())
	}

	var parsed ffprobeJSON
	if err := common.Unmarshal(stdout, &parsed); err != nil {
		return nil, fmt.Errorf("parse ffprobe JSON: %w", err)
	}

	res := &MediaProbeResult{
		FormatName: parsed.Format.FormatName,
	}
	if size, err := strconv.ParseInt(strings.TrimSpace(parsed.Format.Size), 10, 64); err == nil && size >= 0 {
		res.SizeBytes = size
	} else if st, statErr := os.Stat(safeIn); statErr == nil {
		res.SizeBytes = st.Size()
	}
	if br, err := strconv.ParseInt(strings.TrimSpace(parsed.Format.BitRate), 10, 64); err == nil && br >= 0 {
		res.BitRate = br
	}

	rawDuration := 0.0
	if parsed.Format.Duration != "" && parsed.Format.Duration != "N/A" {
		if d, err := strconv.ParseFloat(strings.TrimSpace(parsed.Format.Duration), 64); err == nil {
			rawDuration = d
		}
	}

	for _, s := range parsed.Streams {
		switch s.CodecType {
		case "video":
			res.HasVideo = true
			if res.VideoCodec == "" {
				res.VideoCodec = s.CodecName
			}
			if s.Width > 0 && res.Width == 0 {
				res.Width = s.Width
			}
			if s.Height > 0 && res.Height == 0 {
				res.Height = s.Height
			}
			if res.FPS == 0 {
				res.FPS = parseFFprobeFPS(s.AvgFrameRate)
				if res.FPS == 0 {
					res.FPS = parseFFprobeFPS(s.RFrameRate)
				}
			}
			if rawDuration == 0 && s.Duration != "" && s.Duration != "N/A" {
				if d, err := strconv.ParseFloat(strings.TrimSpace(s.Duration), 64); err == nil {
					rawDuration = d
				}
			}
		case "audio":
			res.HasAudio = true
			if res.AudioCodec == "" {
				res.AudioCodec = s.CodecName
			}
			if s.Channels > 0 && res.AudioChannels == 0 {
				res.AudioChannels = s.Channels
			}
			if sr, err := strconv.Atoi(strings.TrimSpace(s.SampleRate)); err == nil && sr > 0 && res.SampleRate == 0 {
				res.SampleRate = sr
			}
			if rawDuration == 0 && s.Duration != "" && s.Duration != "N/A" {
				if d, err := strconv.ParseFloat(strings.TrimSpace(s.Duration), 64); err == nil {
					rawDuration = d
				}
			}
		}
	}

	// Saturate/validate probed duration & dimensions
	if rawDuration > 0 {
		dur, ms, clamped, durErr := SaturateMediaDuration(rawDuration, MaxVideoDurationSec)
		if durErr != nil {
			return nil, durErr
		}
		res.DurationSec = math.Round(dur*1000) / 1000
		res.DurationMS = ms
		res.Clamped = clamped
	}
	if res.Width > MaxImageDim*2 || res.Height > MaxImageDim*2 {
		return nil, msgf("Media resolution (%dx%d) exceeds safe upper bound", res.Width, res.Height)
	}

	res.MediaType = inferProbeMediaType(res)
	return res, nil
}

func inferProbeMediaType(p *MediaProbeResult) string {
	fmtLower := strings.ToLower(p.FormatName)
	imageCodecs := map[string]bool{
		"png": true, "mjpeg": true, "webp": true, "bmp": true, "tiff": true,
	}
	if p.HasVideo && !p.HasAudio {
		if strings.Contains(fmtLower, "image2") ||
			strings.Contains(fmtLower, "_pipe") ||
			strings.Contains(fmtLower, "webp") ||
			(imageCodecs[strings.ToLower(p.VideoCodec)] && p.DurationSec <= 0.1) ||
			(fmtLower == "gif" && p.DurationSec <= 0.1) {
			return "image"
		}
		return "video"
	}
	if p.HasVideo {
		return "video"
	}
	if p.HasAudio {
		return "audio"
	}
	return "unknown"
}

func parseFFprobeFPS(raw string) float64 {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw == "0/0" || raw == "N/A" {
		return 0
	}
	if numStr, denStr, ok := strings.Cut(raw, "/"); ok {
		num, err1 := strconv.ParseFloat(numStr, 64)
		den, err2 := strconv.ParseFloat(denStr, 64)
		if err1 == nil && err2 == nil && den > 0 {
			fps := num / den
			if !math.IsNaN(fps) && !math.IsInf(fps, 0) && fps > 0 && fps <= 240 {
				return math.Round(fps*100) / 100
			}
		}
		return 0
	}
	if v, err := strconv.ParseFloat(raw, 64); err == nil && v > 0 && v <= 240 {
		return math.Round(v*100) / 100
	}
	return 0
}

type ExecutionOutput struct {
	OutputPath string
	Filename   string
	MimeType   string
	SizeBytes  int64
	Meta       map[string]any
}

// ExecuteOperation runs any of the 18 validated media operations using strictly typed
// ffmpeg/ffprobe argument arrays and `-protocol_whitelist file,pipe`.
func (r *FFmpegRunner) ExecuteOperation(
	ctx context.Context,
	op string,
	params OperationParams,
	inputPaths []string,
	outputDir string,
	jobID string,
) (*ExecutionOutput, error) {
	safeInputs := make([]string, len(inputPaths))
	for i, p := range inputPaths {
		safe, err := ValidateManagedPath(r.ManagedRoot, p)
		if err != nil {
			return nil, err
		}
		safeInputs[i] = safe
	}
	if _, err := ValidateManagedPath(r.ManagedRoot, outputDir); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return nil, fmt.Errorf("create output dir: %w", err)
	}

	// Probe primary input (and all inputs for join)
	primaryProbe, err := r.Probe(ctx, safeInputs[0])
	if err != nil {
		return nil, err
	}
	spec, err := ValidateOperationRequest(op, &params, len(safeInputs), primaryProbe)
	if err != nil {
		return nil, err
	}

	// ① query (ffprobe JSON)
	if spec.ID == "query" {
		outName := jobID + "_probe.json"
		outPath := filepath.Join(outputDir, outName)
		encoded, err := common.Marshal(primaryProbe)
		if err != nil {
			return nil, err
		}
		if err := os.WriteFile(outPath, encoded, 0o600); err != nil {
			return nil, err
		}
		return &ExecutionOutput{
			OutputPath: outPath,
			Filename:   outName,
			MimeType:   "application/json",
			SizeBytes:  int64(len(encoded)),
			Meta: map[string]any{
				"probe": primaryProbe,
			},
		}, nil
	}

	var (
		args    []string
		outExt  string
		outMime string
	)

	switch spec.ID {
	// ② Image Convert
	case "convert":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_convert"+outExt)
		args = buildImageFFmpegArgs(safeInputs[0], "", params.Format, *params.Quality, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_convert"+outExt, outMime)

	// ③ Image Compress
	case "compress":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_compress"+outExt)
		vf := ""
		if params.MaxWidth != nil && *params.MaxWidth > 0 {
			vf = fmt.Sprintf("scale='min(%d,iw)':-2", *params.MaxWidth)
		}
		args = buildImageFFmpegArgs(safeInputs[0], vf, params.Format, *params.Quality, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_compress"+outExt, outMime)

	// ④ Image Resize
	case "resize":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_resize"+outExt)
		vf := buildResizeFilter(params)
		args = buildImageFFmpegArgs(safeInputs[0], vf, params.Format, 90, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_resize"+outExt, outMime)

	// ⑤ Image Crop
	case "crop":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_crop"+outExt)
		vf := fmt.Sprintf("crop=%d:%d:%d:%d", *params.Width, *params.Height, *params.X, *params.Y)
		args = buildImageFFmpegArgs(safeInputs[0], vf, params.Format, 92, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_crop"+outExt, outMime)

	// ⑥ Image Rotate
	case "rotate":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_rotate"+outExt)
		vf := buildRotateFilter(*params.Degrees)
		args = buildImageFFmpegArgs(safeInputs[0], vf, params.Format, 92, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_rotate"+outExt, outMime)

	// ⑦ Image Flip
	case "flip":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_flip"+outExt)
		vf := "hflip"
		if params.Direction == "vertical" {
			vf = "vflip"
		} else if params.Direction == "both" {
			vf = "hflip,vflip"
		}
		args = buildImageFFmpegArgs(safeInputs[0], vf, params.Format, 92, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_flip"+outExt, outMime)

	// ⑧ Video Trim
	case "trim":
		outPath := filepath.Join(outputDir, jobID+"_trim.mp4")
		dur := *params.EndSec - *params.StartSec
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-ss", fmt.Sprintf("%.3f", *params.StartSec),
			"-i", safeInputs[0],
			"-t", fmt.Sprintf("%.3f", dur),
			"-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
			"-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
		}
		if primaryProbe.HasAudio {
			args = append(args, "-c:a", "aac", "-b:a", "128k")
		} else {
			args = append(args, "-an")
		}
		args = append(args, "-movflags", "+faststart", outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_trim.mp4", "video/mp4")

	// ⑨ Video to Animated GIF (palettegen + paletteuse)
	case "gif":
		outPath := filepath.Join(outputDir, jobID+"_animated.gif")
		filter := fmt.Sprintf(
			"fps=%d,scale=%d:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
			*params.FPS, *params.Width,
		)
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-ss", fmt.Sprintf("%.3f", *params.StartSec),
			"-t", fmt.Sprintf("%.3f", *params.DurationSec),
			"-i", safeInputs[0],
			"-vf", filter,
			"-loop", "0",
			outPath,
		}
		return r.runAndFinalize(ctx, args, outPath, jobID+"_animated.gif", "image/gif")

	// ⑩ Extract Audio from Video
	case "extract":
		outExt, outMime = audioFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_audio"+outExt)
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-vn",
		}
		args = append(args, audioCodecArgs(params.Format)...)
		args = append(args, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_audio"+outExt, outMime)

	// ⑪ Mute Video
	case "mute":
		outPath := filepath.Join(outputDir, jobID+"_muted.mp4")
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-c:v", "copy",
			"-an",
			"-movflags", "+faststart",
			outPath,
		}
		return r.runAndFinalize(ctx, args, outPath, jobID+"_muted.mp4", "video/mp4")

	// ⑫ Dub Video (replace or mix voiceover audio track)
	case "dub":
		outPath := filepath.Join(outputDir, jobID+"_dubbed.mp4")
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[1],
		}
		if params.Mode == "mix" && primaryProbe.HasAudio {
			fc := fmt.Sprintf(
				"[0:a]volume=%.3f[a0];[1:a]volume=%.3f[a1];[a0][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]",
				*params.OriginalVolume, *params.DubVolume,
			)
			args = append(args,
				"-filter_complex", fc,
				"-map", "0:v:0", "-map", "[aout]",
				"-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
				"-shortest", "-movflags", "+faststart", outPath,
			)
		} else {
			fc := fmt.Sprintf("[1:a]volume=%.3f[aout]", *params.DubVolume)
			args = append(args,
				"-filter_complex", fc,
				"-map", "0:v:0", "-map", "[aout]",
				"-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
				"-shortest", "-movflags", "+faststart", outPath,
			)
		}
		return r.runAndFinalize(ctx, args, outPath, jobID+"_dubbed.mp4", "video/mp4")

	// ⑬ Mix Background Music onto Video
	case "bgm":
		outPath := filepath.Join(outputDir, jobID+"_bgm.mp4")
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[1],
		}
		if primaryProbe.HasAudio {
			fc := fmt.Sprintf(
				"[0:a]volume=%.3f[a0];[1:a]volume=%.3f[a1];[a0][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]",
				*params.OriginalVolume, *params.BGMVolume,
			)
			args = append(args,
				"-filter_complex", fc,
				"-map", "0:v:0", "-map", "[aout]",
				"-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
				"-shortest", "-movflags", "+faststart", outPath,
			)
		} else {
			fc := fmt.Sprintf("[1:a]volume=%.3f[aout]", *params.BGMVolume)
			args = append(args,
				"-filter_complex", fc,
				"-map", "0:v:0", "-map", "[aout]",
				"-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
				"-shortest", "-movflags", "+faststart", outPath,
			)
		}
		return r.runAndFinalize(ctx, args, outPath, jobID+"_bgm.mp4", "video/mp4")

	// ⑭ Video Speed Adjustment (setpts + chained atempo)
	case "speed":
		outPath := filepath.Join(outputDir, jobID+"_speed.mp4")
		spd := *params.Speed
		vFilter := fmt.Sprintf("setpts=%.6f*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2", 1.0/spd)
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-vf", vFilter,
			"-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
		}
		if primaryProbe.HasAudio {
			args = append(args, "-af", BuildAtempoFilterChain(spd), "-c:a", "aac", "-b:a", "128k")
		} else {
			args = append(args, "-an")
		}
		args = append(args, "-movflags", "+faststart", outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_speed.mp4", "video/mp4")

	// ⑮ Join 2-10 Video Clips via safe normalized filter_complex concat
	case "join":
		outPath := filepath.Join(outputDir, jobID+"_joined.mp4")
		probes := make([]*MediaProbeResult, len(safeInputs))
		probes[0] = primaryProbe
		anyAudio := primaryProbe.HasAudio
		totalDur := primaryProbe.DurationSec
		for i := 1; i < len(safeInputs); i++ {
			p, pErr := r.Probe(ctx, safeInputs[i])
			if pErr != nil {
				return nil, pErr
			}
			probes[i] = p
			if p.HasAudio {
				anyAudio = true
			}
			totalDur += p.DurationSec
		}
		if totalDur > MaxVideoDurationSec {
			return nil, msgf("Combined video duration exceeds maximum allowed limit (%.0fs)", MaxVideoDurationSec)
		}

		targetW := primaryProbe.Width
		targetH := primaryProbe.Height
		if targetW <= 0 || targetH <= 0 {
			targetW, targetH = 1280, 720
		}
		targetW = max(16, (targetW/2)*2)
		targetH = max(16, (targetH/2)*2)

		args = []string{"-y", "-hide_banner", "-loglevel", "error"}
		for _, in := range safeInputs {
			args = append(args, "-protocol_whitelist", ProtocolWhitelist, "-i", in)
		}

		var fc strings.Builder
		var concatInputs strings.Builder
		for i, p := range probes {
			fmt.Fprintf(&fc, "[%d:v]scale=%d:%d:force_original_aspect_ratio=decrease,pad=%d:%d:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v%d];",
				i, targetW, targetH, targetW, targetH, i)
			if anyAudio {
				if p.HasAudio {
					fmt.Fprintf(&fc, "[%d:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[a%d];", i, i)
				} else {
					dur := p.DurationSec
					if dur <= 0 {
						dur = 1.0
					}
					fmt.Fprintf(&fc, "anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:%.3f[a%d];", dur, i)
				}
				fmt.Fprintf(&concatInputs, "[v%d][a%d]", i, i)
			} else {
				fmt.Fprintf(&concatInputs, "[v%d]", i)
			}
		}
		if anyAudio {
			fmt.Fprintf(&fc, "%sconcat=n=%d:v=1:a=1[vout][aout]", concatInputs.String(), len(safeInputs))
			args = append(args,
				"-filter_complex", fc.String(),
				"-map", "[vout]", "-map", "[aout]",
				"-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
				"-c:a", "aac", "-b:a", "128k",
				"-movflags", "+faststart", outPath,
			)
		} else {
			fmt.Fprintf(&fc, "%sconcat=n=%d:v=1:a=0[vout]", concatInputs.String(), len(safeInputs))
			args = append(args,
				"-filter_complex", fc.String(),
				"-map", "[vout]",
				"-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
				"-an",
				"-movflags", "+faststart", outPath,
			)
		}
		return r.runAndFinalize(ctx, args, outPath, jobID+"_joined.mp4", "video/mp4")

	// ⑯ Screenshot Frame Capture
	case "screenshot":
		outExt, outMime = imageFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_frame"+outExt)
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-ss", fmt.Sprintf("%.3f", *params.TimestampSec),
			"-i", safeInputs[0],
			"-frames:v", "1",
		}
		if params.Format == "jpeg" {
			args = append(args, "-q:v", "3")
		}
		args = append(args, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_frame"+outExt, outMime)

	// ⑰ Reverse Video (+ Audio when present, <= 120s bounded)
	case "reverse":
		outPath := filepath.Join(outputDir, jobID+"_reverse.mp4")
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-vf", "reverse,scale=trunc(iw/2)*2:trunc(ih/2)*2",
			"-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
		}
		if primaryProbe.HasAudio {
			args = append(args, "-af", "areverse", "-c:a", "aac", "-b:a", "128k")
		} else {
			args = append(args, "-an")
		}
		args = append(args, "-movflags", "+faststart", outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_reverse.mp4", "video/mp4")

	// ⑱ Audio Volume Adjustment
	case "volume":
		outExt, outMime = audioFormatInfo(params.Format)
		outPath := filepath.Join(outputDir, jobID+"_volume"+outExt)
		volExpr := fmt.Sprintf("volume=%.4f", 1.0)
		if params.GainDB != nil {
			volExpr = fmt.Sprintf("volume=%.2fdB", *params.GainDB)
		} else if params.Volume != nil {
			volExpr = fmt.Sprintf("volume=%.4f", *params.Volume)
		}
		args = []string{
			"-y", "-hide_banner", "-loglevel", "error",
			"-protocol_whitelist", ProtocolWhitelist,
			"-i", safeInputs[0],
			"-vn",
			"-af", volExpr,
		}
		args = append(args, audioCodecArgs(params.Format)...)
		args = append(args, outPath)
		return r.runAndFinalize(ctx, args, outPath, jobID+"_volume"+outExt, outMime)
	}

	return nil, msgf("Unsupported media operation: %s", op)
}

func (r *FFmpegRunner) runAndFinalize(ctx context.Context, args []string, outPath, outName, outMime string) (*ExecutionOutput, error) {
	if _, _, err := r.runCmd(ctx, r.FFmpegBin, args); err != nil {
		_ = os.Remove(outPath)
		return nil, err
	}
	st, err := os.Stat(outPath)
	if err != nil || st.Size() == 0 {
		_ = os.Remove(outPath)
		return nil, common.NewMessage("Media processing produced an empty output file")
	}
	meta := map[string]any{}
	if outProbe, probeErr := r.Probe(ctx, outPath); probeErr == nil {
		meta["probe"] = outProbe
	}
	return &ExecutionOutput{
		OutputPath: outPath,
		Filename:   outName,
		MimeType:   outMime,
		SizeBytes:  st.Size(),
		Meta:       meta,
	}, nil
}

// BuildAtempoFilterChain constructs chained FFmpeg `atempo` filters for any speed in [0.25, 4.0],
// since a single FFmpeg `atempo` instance only accepts values in [0.5, 2.0].
func BuildAtempoFilterChain(speed float64) string {
	var stages []string
	rem := speed
	for rem > 2.0 {
		stages = append(stages, "atempo=2.0000")
		rem /= 2.0
	}
	for rem < 0.5 {
		stages = append(stages, "atempo=0.5000")
		rem /= 0.5
	}
	stages = append(stages, fmt.Sprintf("atempo=%.4f", rem))
	return strings.Join(stages, ",")
}

func buildImageFFmpegArgs(inputPath, vf, format string, quality int, outputPath string) []string {
	args := []string{
		"-y", "-hide_banner", "-loglevel", "error",
		"-protocol_whitelist", ProtocolWhitelist,
		"-i", inputPath,
	}
	if vf != "" {
		args = append(args, "-vf", vf)
	}
	switch format {
	case "jpeg":
		// Map 1..100 quality onto FFmpeg mjpeg qscale 31..2
		qscale := max(2, min(31, int(math.Round(31.0-(float64(quality)/100.0)*29.0))))
		args = append(args, "-frames:v", "1", "-q:v", strconv.Itoa(qscale))
	case "webp":
		args = append(args, "-frames:v", "1", "-c:v", "libwebp", "-quality", strconv.Itoa(quality))
	case "gif":
		args = append(args, "-frames:v", "1")
	default: // png
		args = append(args, "-frames:v", "1", "-c:v", "png")
	}
	args = append(args, outputPath)
	return args
}

func buildResizeFilter(p OperationParams) string {
	keep := p.KeepAspect == nil || *p.KeepAspect
	if p.Width != nil && p.Height != nil {
		if keep {
			return fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=decrease", *p.Width, *p.Height)
		}
		return fmt.Sprintf("scale=%d:%d", *p.Width, *p.Height)
	}
	if p.Width != nil {
		return fmt.Sprintf("scale=%d:-1", *p.Width)
	}
	return fmt.Sprintf("scale=-1:%d", *p.Height)
}

func buildRotateFilter(degrees float64) string {
	norm := math.Mod(degrees, 360)
	if norm < 0 {
		norm += 360
	}
	switch {
	case math.Abs(norm-90) < 0.01:
		return "transpose=1"
	case math.Abs(norm-180) < 0.01:
		return "transpose=1,transpose=1"
	case math.Abs(norm-270) < 0.01:
		return "transpose=2"
	case math.Abs(norm) < 0.01:
		return "null"
	default:
		rad := norm * math.Pi / 180.0
		return fmt.Sprintf("rotate=%.6f:ow=rotw(%.6f):oh=roth(%.6f):fillcolor=none", rad, rad, rad)
	}
}

func imageFormatInfo(format string) (ext string, mime string) {
	switch format {
	case "jpeg":
		return ".jpg", "image/jpeg"
	case "webp":
		return ".webp", "image/webp"
	case "gif":
		return ".gif", "image/gif"
	default:
		return ".png", "image/png"
	}
}

func audioFormatInfo(format string) (ext string, mime string) {
	switch format {
	case "wav":
		return ".wav", "audio/wav"
	case "aac":
		return ".m4a", "audio/mp4"
	case "ogg":
		return ".ogg", "audio/ogg"
	default:
		return ".mp3", "audio/mpeg"
	}
}

func audioCodecArgs(format string) []string {
	switch format {
	case "wav":
		return []string{"-c:a", "pcm_s16le"}
	case "aac":
		return []string{"-c:a", "aac", "-b:a", "192k"}
	case "ogg":
		return []string{"-c:a", "libvorbis", "-q:a", "4"}
	default:
		return []string{"-c:a", "libmp3lame", "-b:a", "192k"}
	}
}
