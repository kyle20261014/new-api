package mediaworker

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/gabriel-vasile/mimetype"
	"gorm.io/gorm"
)

const (
	DefaultMaxConcurrency = 4
	DefaultJobTimeout     = 120 * time.Second
	ManagedResolvedSubdir = "_resolved"
)

type InputRef struct {
	Kind     string `json:"kind"` // upload | job | asset | chat_attachment | chat_generated | studio_task
	ID       string `json:"id"`
	FileName string `json:"file_name,omitempty"`
	MimeType string `json:"mime_type,omitempty"`
}

type UploadedInput struct {
	FileName string
	Data     []byte
}

type SubmitJobInput struct {
	UserID         int
	ConversationID string
	SourceOrigin   string
	Operation      string
	Params         OperationParams
	InputRefs      []InputRef
	UploadedFiles  []UploadedInput
	Sync           bool
}

// SaveToAssetLibraryFunc is an integration seam allowing Wave 2 (`mowan_workspace_assets`)
// to promote a finished media job output into the user's private asset library.
type SaveToAssetLibraryFunc func(ctx context.Context, db *gorm.DB, userID int, job *MediaJob, localFilePath string) (assetID string, assetURL string, err error)

// ResolveAssetPathFunc is an integration seam allowing Wave 2 (`mowan_workspace_assets`)
// to resolve `asset`, `chat_attachment`, or `chat_generated` references to managed local files.
type ResolveAssetPathFunc func(ctx context.Context, db *gorm.DB, userID int, ref InputRef) (localPath string, fileName string, mimeType string, err error)

type Worker struct {
	StorageRoot    string
	MaxConcurrency int
	JobTimeout     time.Duration
	Runner         *FFmpegRunner

	sem chan struct{}

	mu            sync.Mutex
	activeCancels map[string]context.CancelFunc

	hooksMu           sync.RWMutex
	saveToAssetFn     SaveToAssetLibraryFunc
	resolveAssetPathF ResolveAssetPathFunc
}

func defaultStorageRoot() string {
	if env := strings.TrimSpace(os.Getenv("MOWAN_MEDIAWORKER_DIR")); env != "" {
		return env
	}
	return filepath.Join("data", "mowan-workspace", "media-jobs")
}

func NewWorker(storageRoot string, maxConcurrency int, jobTimeout time.Duration) *Worker {
	if strings.TrimSpace(storageRoot) == "" {
		storageRoot = defaultStorageRoot()
	}
	if maxConcurrency <= 0 {
		maxConcurrency = DefaultMaxConcurrency
	}
	if jobTimeout <= 0 {
		jobTimeout = DefaultJobTimeout
	}
	absRoot, err := filepath.Abs(storageRoot)
	if err == nil {
		storageRoot = absRoot
	}
	return &Worker{
		StorageRoot:    storageRoot,
		MaxConcurrency: maxConcurrency,
		JobTimeout:     jobTimeout,
		Runner:         NewFFmpegRunner(storageRoot),
		sem:            make(chan struct{}, maxConcurrency),
		activeCancels:  make(map[string]context.CancelFunc),
	}
}

func (w *Worker) SetSaveToAssetLibraryFunc(fn SaveToAssetLibraryFunc) {
	w.hooksMu.Lock()
	w.saveToAssetFn = fn
	w.hooksMu.Unlock()
}

func (w *Worker) SetResolveAssetPathFunc(fn ResolveAssetPathFunc) {
	w.hooksMu.Lock()
	w.resolveAssetPathF = fn
	w.hooksMu.Unlock()
}

// ValidateMediaBytes checks magic bytes via mimetype, blocks SVG/HTML/JS/executables,
// and enforces per-media-type size limits (image<=20MB, audio<=50MB, video<=300MB).
func ValidateMediaBytes(filename string, data []byte, expectedMedia string) (string, string, error) {
	if len(data) == 0 {
		return "", "", common.NewMessage("Uploaded media file cannot be empty")
	}
	head := bytes.ToLower(bytes.TrimSpace(data[:min(len(data), 512)]))
	if bytes.Contains(head, []byte("<svg")) ||
		bytes.Contains(head, []byte("<script")) ||
		bytes.Contains(head, []byte("<!doctype html")) ||
		bytes.Contains(head, []byte("<html")) {
		return "", "", common.NewMessage("SVG, HTML, and active script payloads are not allowed")
	}
	detected := mimetype.Detect(data)
	if detected == nil {
		return "", "", common.NewMessage("Unable to identify media file format")
	}
	mimeStr := strings.ToLower(strings.TrimSpace(detected.String()))
	if base, _, ok := strings.Cut(mimeStr, ";"); ok {
		mimeStr = strings.TrimSpace(base)
	}
	if strings.Contains(mimeStr, "svg") || strings.Contains(mimeStr, "html") || strings.Contains(mimeStr, "xml") ||
		strings.Contains(mimeStr, "executable") || strings.Contains(mimeStr, "dosexec") || strings.Contains(mimeStr, "elf") {
		return "", "", msgf("Unsupported or unsafe media MIME type: %s", mimeStr)
	}

	mediaKind := ""
	switch {
	case strings.HasPrefix(mimeStr, "image/"):
		mediaKind = "image"
		if int64(len(data)) > MaxImageInputBytes {
			return "", "", common.NewMessage("Image file size cannot exceed 20 MB")
		}
	case strings.HasPrefix(mimeStr, "audio/") || mimeStr == "application/ogg":
		mediaKind = "audio"
		if int64(len(data)) > MaxAudioInputBytes {
			return "", "", common.NewMessage("Audio file size cannot exceed 50 MB")
		}
	case strings.HasPrefix(mimeStr, "video/") || mimeStr == "application/mp4":
		mediaKind = "video"
		if int64(len(data)) > MaxVideoInputBytes {
			return "", "", common.NewMessage("Video file size cannot exceed 300 MB")
		}
	default:
		// Some raw MP3/AAC files or WebM containers may report octet-stream/x-matroska;
		// allow only known audio/video extensions and let ffprobe verify strictly!
		ext := strings.ToLower(filepath.Ext(filename))
		switch ext {
		case ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac":
			mediaKind = "audio"
			if int64(len(data)) > MaxAudioInputBytes {
				return "", "", common.NewMessage("Audio file size cannot exceed 50 MB")
			}
		case ".mp4", ".mov", ".webm", ".mkv", ".avi":
			mediaKind = "video"
			if int64(len(data)) > MaxVideoInputBytes {
				return "", "", common.NewMessage("Video file size cannot exceed 300 MB")
			}
		default:
			return "", "", msgf("Unsupported media format: %s", mimeStr)
		}
	}

	if expectedMedia != "" && expectedMedia != "any" && mediaKind != expectedMedia {
		// Allow GIF/WebP images on image ops and MP4 with audio on audio/video ops
		if !(expectedMedia == "audio" && mediaKind == "video") {
			return "", "", msgf("Expected %s input, but received %s (%s)", expectedMedia, mediaKind, mimeStr)
		}
	}
	return mimeStr, mediaKind, nil
}

func (w *Worker) newJobID() string {
	randPart, err := common.GenerateRandomCharsKey(16)
	if err != nil || randPart == "" {
		randPart = strings.ReplaceAll(common.GetUUID(), "-", "")[:16]
	}
	return "mjob_" + randPart
}

// SubmitJob validates the operation, stages inputs safely inside StorageRoot, persists a
// MediaJob row, and executes either synchronously (when Sync=true) or asynchronously on
// the bounded concurrency semaphore.
func (w *Worker) SubmitJob(ctx context.Context, db *gorm.DB, in SubmitJobInput) (*MediaJob, error) {
	if db == nil {
		return nil, errors.New("mediaworker database unavailable")
	}
	if in.UserID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}

	totalInputs := len(in.UploadedFiles) + len(in.InputRefs)
	paramsCopy := in.Params
	spec, err := ValidateOperationRequest(in.Operation, &paramsCopy, totalInputs, nil)
	if err != nil {
		return nil, err
	}

	jobID := w.newJobID()
	jobDir := filepath.Join(w.StorageRoot, strconv.Itoa(in.UserID), jobID)
	inputDir := filepath.Join(jobDir, "inputs")
	outputDir := filepath.Join(jobDir, "outputs")
	if err := os.MkdirAll(inputDir, 0o700); err != nil {
		return nil, fmt.Errorf("create media job input dir: %w", err)
	}
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return nil, fmt.Errorf("create media job output dir: %w", err)
	}

	cleanupOnErr := func() { _ = os.RemoveAll(jobDir) }

	stagedInputs := make([]string, 0, totalInputs)
	recordedRefs := make([]InputRef, 0, totalInputs)

	// Stage referenced existing owned inputs first (preserving order with uploaded files)
	for idx, ref := range in.InputRefs {
		expected := spec.InputMedia
		if idx == 1 && spec.SecondaryType != "" {
			expected = spec.SecondaryType
		}
		stagedPath, cleanRef, resolveErr := w.stageInputRef(ctx, db, in.UserID, ref, inputDir, idx, expected)
		if resolveErr != nil {
			cleanupOnErr()
			return nil, resolveErr
		}
		stagedInputs = append(stagedInputs, stagedPath)
		recordedRefs = append(recordedRefs, cleanRef)
	}

	for idx, up := range in.UploadedFiles {
		pos := len(in.InputRefs) + idx
		expected := spec.InputMedia
		if pos == 1 && spec.SecondaryType != "" {
			expected = spec.SecondaryType
		}
		mimeStr, _, valErr := ValidateMediaBytes(up.FileName, up.Data, expected)
		if valErr != nil {
			cleanupOnErr()
			return nil, valErr
		}
		ext := safeMediaExt(up.FileName, mimeStr)
		dstPath := filepath.Join(inputDir, fmt.Sprintf("in_%d%s", pos, ext))
		if err := os.WriteFile(dstPath, up.Data, 0o600); err != nil {
			cleanupOnErr()
			return nil, fmt.Errorf("write staged media input: %w", err)
		}
		stagedInputs = append(stagedInputs, dstPath)
		recordedRefs = append(recordedRefs, InputRef{
			Kind:     "upload",
			ID:       fmt.Sprintf("inline_%d", pos),
			FileName: filepath.Base(up.FileName),
			MimeType: mimeStr,
		})
	}

	paramsBytes, _ := common.Marshal(paramsCopy)
	refsBytes, _ := common.Marshal(recordedRefs)
	now := time.Now().Unix()
	job := &MediaJob{
		ID:             jobID,
		UserID:         in.UserID,
		ConversationID: strings.TrimSpace(in.ConversationID),
		SourceOrigin:   ValidateSourceOrigin(in.SourceOrigin),
		Operation:      spec.ID,
		ParamsJSON:     string(paramsBytes),
		InputRefsJSON:  string(refsBytes),
		Status:         JobStatusQueued,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if err := db.WithContext(ctx).Create(job).Error; err != nil {
		cleanupOnErr()
		return nil, err
	}

	if in.Sync {
		w.executeJob(ctx, db, job, paramsCopy, stagedInputs, inputDir, outputDir)
		// Reload latest persisted row
		var fresh MediaJob
		if err := db.WithContext(ctx).First(&fresh, "id = ?", job.ID).Error; err == nil {
			return &fresh, nil
		}
		return job, nil
	}

	go w.executeJob(context.Background(), db, job, paramsCopy, stagedInputs, inputDir, outputDir)
	return job, nil
}

func (w *Worker) executeJob(
	parentCtx context.Context,
	db *gorm.DB,
	job *MediaJob,
	params OperationParams,
	stagedInputs []string,
	inputDir string,
	outputDir string,
) {
	defer func() {
		// Remove input scratch files once ffmpeg completes; keep only output!
		_ = os.RemoveAll(inputDir)
	}()

	runCtx, cancel := context.WithTimeout(parentCtx, w.JobTimeout)
	w.mu.Lock()
	w.activeCancels[job.ID] = cancel
	w.mu.Unlock()
	defer func() {
		w.mu.Lock()
		delete(w.activeCancels, job.ID)
		w.mu.Unlock()
		cancel()
	}()

	// Acquire bounded concurrency semaphore
	select {
	case w.sem <- struct{}{}:
		defer func() { <-w.sem }()
	case <-runCtx.Done():
		w.markJobTerminal(db, job.ID, JobStatusCancelled, "", "", 0, "", "", "Media job cancelled while queued")
		return
	}

	_ = db.Model(&MediaJob{}).Where("id = ?", job.ID).Updates(map[string]any{
		"status":     JobStatusRunning,
		"updated_at": time.Now().Unix(),
	}).Error

	out, err := w.Runner.ExecuteOperation(runCtx, job.Operation, params, stagedInputs, outputDir, job.ID)
	if err != nil {
		status := JobStatusFailed
		errMsg := err.Error()
		if errors.Is(runCtx.Err(), context.Canceled) || errors.Is(err, context.Canceled) {
			status = JobStatusCancelled
			errMsg = "Cancelled by user"
		}
		w.markJobTerminal(db, job.ID, status, "", "", 0, "", "", errMsg)
		return
	}

	relOut, relErr := filepath.Rel(w.StorageRoot, out.OutputPath)
	if relErr != nil {
		w.markJobTerminal(db, job.ID, JobStatusFailed, "", "", 0, "", "", "Failed to store output relative path")
		return
	}
	metaBytes, _ := common.Marshal(out.Meta)
	w.markJobTerminal(
		db,
		job.ID,
		JobStatusSucceeded,
		out.MimeType,
		out.Filename,
		out.SizeBytes,
		filepath.ToSlash(relOut),
		string(metaBytes),
		"",
	)
}

func (w *Worker) markJobTerminal(
	db *gorm.DB,
	jobID, status, mime, filename string,
	size int64,
	relPath, metaJSON, errMsg string,
) {
	q := db.Model(&MediaJob{}).Where("id = ?", jobID)
	if status != JobStatusCancelled {
		q = q.Where("status <> ?", JobStatusCancelled)
	}
	_ = q.Updates(map[string]any{
		"status":            status,
		"output_mime":       mime,
		"output_filename":   filename,
		"output_size_bytes": size,
		"output_path":       relPath,
		"output_meta_json":  metaJSON,
		"error_message":     errMsg,
		"updated_at":        time.Now().Unix(),
	}).Error
}

func (w *Worker) stageInputRef(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	ref InputRef,
	inputDir string,
	idx int,
	expectedMedia string,
) (string, InputRef, error) {
	kind := strings.ToLower(strings.TrimSpace(ref.Kind))
	id := strings.TrimSpace(ref.ID)
	if id == "" || strings.Contains(id, "..") || strings.ContainsAny(id, `/\`) {
		return "", InputRef{}, common.NewMessage("Invalid input reference identifier")
	}

	var srcPath, fileName, mimeHint string
	switch kind {
	case "upload":
		var up workspace.WorkspaceUpload
		if err := db.WithContext(ctx).First(&up, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return "", InputRef{}, common.NewMessage("Referenced upload does not exist or belongs to another user")
		}
		resolved, err := workspace.ResolveUploadFilePath(&up)
		if err != nil {
			return "", InputRef{}, common.NewMessage("Referenced upload file is unavailable")
		}
		srcPath = resolved
		fileName = up.ID + filepath.Ext(up.RelPath)
		mimeHint = up.MimeType

	case "job":
		var prev MediaJob
		if err := db.WithContext(ctx).First(&prev, "id = ? AND user_id = ? AND status = ?", id, userID, JobStatusSucceeded).Error; err != nil {
			return "", InputRef{}, common.NewMessage("Referenced media job does not exist or is not completed")
		}
		resolved, err := w.ResolveJobOutputPath(&prev)
		if err != nil {
			return "", InputRef{}, common.NewMessage("Referenced media job output is unavailable")
		}
		srcPath = resolved
		fileName = prev.OutputFilename
		mimeHint = prev.OutputMime

	case "asset", "chat_attachment", "chat_generated", "studio_task":
		w.hooksMu.RLock()
		resolver := w.resolveAssetPathF
		w.hooksMu.RUnlock()
		if resolver == nil {
			// Fallback: allow resolving upload IDs or job IDs passed through chat targets
			var up workspace.WorkspaceUpload
			if err := db.WithContext(ctx).First(&up, "id = ? AND user_id = ?", id, userID).Error; err == nil {
				if resolved, rErr := workspace.ResolveUploadFilePath(&up); rErr == nil {
					srcPath = resolved
					fileName = up.ID + filepath.Ext(up.RelPath)
					mimeHint = up.MimeType
					break
				}
			}
			var prev MediaJob
			if err := db.WithContext(ctx).First(&prev, "id = ? AND user_id = ? AND status = ?", id, userID, JobStatusSucceeded).Error; err == nil {
				if resolved, rErr := w.ResolveJobOutputPath(&prev); rErr == nil {
					srcPath = resolved
					fileName = prev.OutputFilename
					mimeHint = prev.OutputMime
					break
				}
			}
			return "", InputRef{}, msgf("Referenced asset %s could not be resolved", id)
		}
		resolved, fn, mt, err := resolver(ctx, db, userID, ref)
		if err != nil {
			return "", InputRef{}, err
		}
		srcPath = resolved
		fileName = fn
		mimeHint = mt

	default:
		return "", InputRef{}, msgf("Unsupported media input reference kind: %s", ref.Kind)
	}

	// Copy owned source file safely inside this job's managed input directory so ffmpeg
	// only ever reads within StorageRoot!
	// If srcPath is a managed temporary staging file under StorageRoot/_resolved,
	// register deferred removal BEFORE defer f.Close() so LIFO closes the handle first
	// (preventing Windows file-lock errors) and deletes the temp file cleanly.
	resolvedDir := filepath.Join(w.StorageRoot, ManagedResolvedSubdir)
	if rel, relErr := filepath.Rel(resolvedDir, srcPath); relErr == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		defer func(p string) { _ = os.Remove(p) }(srcPath)
	}
	f, err := os.Open(srcPath)
	if err != nil {
		return "", InputRef{}, common.NewMessage("Unable to read referenced media file")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, MaxVideoInputBytes+1))
	if err != nil {
		return "", InputRef{}, common.NewMessage("Unable to read referenced media file")
	}
	if int64(len(data)) > MaxVideoInputBytes {
		return "", InputRef{}, common.NewMessage("Referenced media exceeds 300 MB limit")
	}
	detectedMime, _, err := ValidateMediaBytes(fileName, data, expectedMedia)
	if err != nil {
		return "", InputRef{}, err
	}
	if mimeHint == "" {
		mimeHint = detectedMime
	}
	ext := safeMediaExt(fileName, mimeHint)
	dstPath := filepath.Join(inputDir, fmt.Sprintf("in_%d%s", idx, ext))
	if err := os.WriteFile(dstPath, data, 0o600); err != nil {
		return "", InputRef{}, fmt.Errorf("stage referenced input: %w", err)
	}
	return dstPath, InputRef{
		Kind:     kind,
		ID:       id,
		FileName: filepath.Base(fileName),
		MimeType: mimeHint,
	}, nil
}

func (w *Worker) ResolveJobOutputPath(job *MediaJob) (string, error) {
	if job == nil || strings.TrimSpace(job.OutputPath) == "" {
		return "", errors.New("job has no output path")
	}
	full := filepath.Join(w.StorageRoot, filepath.FromSlash(job.OutputPath))
	return ValidateManagedPath(w.StorageRoot, full)
}

// ErrMediaJobNotFound indicates a requested media processing job does not exist for the user.
var ErrMediaJobNotFound = errors.New("media job not found")

// CancelJob terminates a queued or running media job in place via its active context.CancelFunc
// (stopping FFmpeg immediately) and marks the persisted history record as cancelled without deleting it (W-43).
func (w *Worker) CancelJob(ctx context.Context, db *gorm.DB, userID int, jobID string) (*MediaJob, bool, error) {
	if db == nil {
		return nil, false, errors.New("mediaworker database unavailable")
	}
	var job MediaJob
	if err := db.WithContext(ctx).First(&job, "id = ? AND user_id = ?", strings.TrimSpace(jobID), userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, false, ErrMediaJobNotFound
		}
		return nil, false, err
	}
	if job.Status == JobStatusSucceeded || job.Status == JobStatusFailed || job.Status == JobStatusCancelled {
		return &job, job.Status == JobStatusCancelled, nil
	}

	w.mu.Lock()
	cancel, running := w.activeCancels[job.ID]
	w.mu.Unlock()
	if running && cancel != nil {
		cancel()
	}

	now := time.Now().Unix()
	_ = db.WithContext(ctx).Model(&MediaJob{}).
		Where("id = ? AND user_id = ? AND status IN ?", job.ID, userID, []string{JobStatusQueued, JobStatusRunning}).
		Updates(map[string]any{
			"status":        JobStatusCancelled,
			"error_message": "Cancelled by user",
			"updated_at":    now,
		}).Error

	inputDir := filepath.Join(w.StorageRoot, strconv.Itoa(userID), job.ID, "inputs")
	if safeDir, err := ValidateManagedPath(w.StorageRoot, inputDir); err == nil {
		_ = os.RemoveAll(safeDir)
	}

	var fresh MediaJob
	if err := db.WithContext(ctx).First(&fresh, "id = ? AND user_id = ?", job.ID, userID).Error; err == nil {
		return &fresh, fresh.Status == JobStatusCancelled, nil
	}
	job.Status = JobStatusCancelled
	job.ErrorMessage = "Cancelled by user"
	job.UpdatedAt = now
	return &job, true, nil
}

func (w *Worker) CancelOrDeleteJob(ctx context.Context, db *gorm.DB, userID int, jobID string) error {
	var job MediaJob
	if err := db.WithContext(ctx).First(&job, "id = ? AND user_id = ?", jobID, userID).Error; err != nil {
		return common.NewMessage("Media job not found")
	}

	w.mu.Lock()
	cancel, running := w.activeCancels[jobID]
	w.mu.Unlock()
	if running && cancel != nil {
		cancel()
	}

	// Clean up output files on disk
	jobDir := filepath.Join(w.StorageRoot, strconv.Itoa(userID), jobID)
	if safeDir, err := ValidateManagedPath(w.StorageRoot, jobDir); err == nil {
		_ = os.RemoveAll(safeDir)
	}

	return db.WithContext(ctx).Delete(&MediaJob{}, "id = ? AND user_id = ?", jobID, userID).Error
}

func (w *Worker) SaveJobToAssets(ctx context.Context, db *gorm.DB, userID int, jobID string) (string, string, error) {
	var job MediaJob
	if err := db.WithContext(ctx).First(&job, "id = ? AND user_id = ?", jobID, userID).Error; err != nil {
		return "", "", common.NewMessage("Media job not found")
	}
	if job.Status != JobStatusSucceeded {
		return "", "", common.NewMessage("Only completed media jobs can be saved to the asset library")
	}
	if job.SavedAssetID != "" {
		if strings.HasPrefix(job.SavedAssetID, "ast_") {
			return job.SavedAssetID, workspace.SignedAssetContentURL(job.SavedAssetID, userID), nil
		}
		return job.SavedAssetID, "/api/mowan/workspace/media/jobs/" + job.ID + "/output", nil
	}

	fullPath, err := w.ResolveJobOutputPath(&job)
	if err != nil {
		return "", "", common.NewMessage("Processed media file is unavailable")
	}

	w.hooksMu.RLock()
	customSave := w.saveToAssetFn
	w.hooksMu.RUnlock()

	var assetID, assetURL string
	if customSave != nil {
		assetID, assetURL, err = customSave(ctx, db, userID, &job, fullPath)
		if err != nil {
			return "", "", err
		}
	} else {
		// Standalone Wave-1/Wave-2 default: persist valid raster images into workspace uploads,
		// and assign a stable owned asset reference for video/audio outputs.
		if strings.HasPrefix(job.OutputMime, "image/") && job.OutputSizeBytes <= workspace.MaxEvidenceUploadBytes {
			data, readErr := os.ReadFile(fullPath)
			if readErr == nil {
				if rec, urlStr, storeErr := workspace.StoreValidatedUpload(db, userID, "evidence", data); storeErr == nil {
					assetID = rec.ID
					assetURL = urlStr
				}
			}
		}
		if assetID == "" {
			assetID = "masset_" + strings.TrimPrefix(job.ID, "mjob_")
			assetURL = "/api/mowan/workspace/media/jobs/" + job.ID + "/output"
		}
	}

	if err := db.WithContext(ctx).Model(&MediaJob{}).
		Where("id = ? AND user_id = ?", job.ID, userID).
		Updates(map[string]any{
			"saved_asset_id": assetID,
			"updated_at":     time.Now().Unix(),
		}).Error; err != nil {
		return "", "", err
	}
	return assetID, assetURL, nil
}

func safeMediaExt(filename, mimeStr string) string {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	allowedExts := map[string]bool{
		".png": true, ".jpg": true, ".jpeg": true, ".webp": true, ".gif": true,
		".mp4": true, ".mov": true, ".webm": true, ".mkv": true, ".avi": true,
		".mp3": true, ".wav": true, ".m4a": true, ".aac": true, ".ogg": true, ".flac": true,
	}
	if allowedExts[ext] {
		return ext
	}
	switch mimeStr {
	case "image/png":
		return ".png"
	case "image/jpeg":
		return ".jpg"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "audio/mpeg":
		return ".mp3"
	case "audio/wav", "audio/x-wav":
		return ".wav"
	case "audio/ogg", "application/ogg":
		return ".ogg"
	case "audio/mp4":
		return ".m4a"
	default:
		return ".mp4"
	}
}

var (
	defaultWorkerMu sync.RWMutex
	defaultWorker   *Worker
)

func DefaultWorker() *Worker {
	defaultWorkerMu.RLock()
	w := defaultWorker
	defaultWorkerMu.RUnlock()
	if w != nil {
		return w
	}
	defaultWorkerMu.Lock()
	defer defaultWorkerMu.Unlock()
	if defaultWorker == nil {
		defaultWorker = NewWorker("", DefaultMaxConcurrency, DefaultJobTimeout)
	}
	return defaultWorker
}

func SetDefaultWorker(w *Worker) {
	defaultWorkerMu.Lock()
	defaultWorker = w
	defaultWorkerMu.Unlock()
}

func SetSaveToAssetLibraryFunc(fn SaveToAssetLibraryFunc) {
	DefaultWorker().SetSaveToAssetLibraryFunc(fn)
}

func SetResolveAssetPathFunc(fn ResolveAssetPathFunc) {
	DefaultWorker().SetResolveAssetPathFunc(fn)
}
