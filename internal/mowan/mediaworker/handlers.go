package mediaworker

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

var safeASCIIFilenameRe = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// RegisterRoutes mounts the user-authenticated 18-operation media processing API
// under /api/mowan/workspace/media/*.
func RegisterRoutes(api *gin.RouterGroup) {
	grp := api.Group("/mowan/workspace/media", middleware.DisableCache(), middleware.UserAuth())
	grp.GET("/operations", HandleListOperations)
	grp.POST("/jobs", middleware.UserCriticalRateLimit("workspace-media-job"), HandleCreateJob)
	grp.GET("/jobs", HandleListJobs)
	grp.GET("/jobs/:id", HandleGetJob)
	grp.POST("/jobs/:id/cancel", HandleCancelJob)
	grp.POST("/jobs/:id/save-asset", HandleSaveJobToAssets)
	grp.DELETE("/jobs/:id", HandleDeleteJob)
	grp.POST("/chat-execute", middleware.UserCriticalRateLimit("workspace-media-chat"), HandleChatExecute)

	api.GET("/mowan/workspace/media/jobs/:id/output", middleware.DisableCache(), middleware.WorkspaceMediaAuth(), HandleServeJobOutput)
}

type MediaJobResponse struct {
	ID              string         `json:"id"`
	UserID          int            `json:"user_id"`
	ConversationID  string         `json:"conversation_id"`
	SourceOrigin    string         `json:"source_origin"`
	Operation       string         `json:"operation"`
	Params          map[string]any `json:"params,omitempty"`
	InputRefs       []InputRef     `json:"input_refs,omitempty"`
	Status          string         `json:"status"`
	OutputMime      string         `json:"output_mime"`
	OutputFilename  string         `json:"output_filename"`
	OutputSizeBytes int64          `json:"output_size_bytes"`
	OutputURL       string         `json:"output_url,omitempty"`
	DownloadURL     string         `json:"download_url,omitempty"`
	OutputMeta      map[string]any `json:"output_meta,omitempty"`
	SavedAssetID    string         `json:"saved_asset_id,omitempty"`
	ErrorMessage    string         `json:"error_message,omitempty"`
	CreatedAt       int64          `json:"created_at"`
	UpdatedAt       int64          `json:"updated_at"`
}

func toJobResponse(job *MediaJob) MediaJobResponse {
	resp := MediaJobResponse{
		ID:              job.ID,
		UserID:          job.UserID,
		ConversationID:  job.ConversationID,
		SourceOrigin:    job.SourceOrigin,
		Operation:       job.Operation,
		Status:          job.Status,
		OutputMime:      job.OutputMime,
		OutputFilename:  job.OutputFilename,
		OutputSizeBytes: job.OutputSizeBytes,
		SavedAssetID:    job.SavedAssetID,
		ErrorMessage:    job.ErrorMessage,
		CreatedAt:       job.CreatedAt,
		UpdatedAt:       job.UpdatedAt,
	}
	if strings.TrimSpace(job.ParamsJSON) != "" {
		_ = common.UnmarshalJsonStr(job.ParamsJSON, &resp.Params)
	}
	if strings.TrimSpace(job.InputRefsJSON) != "" {
		_ = common.UnmarshalJsonStr(job.InputRefsJSON, &resp.InputRefs)
	}
	if strings.TrimSpace(job.OutputMetaJSON) != "" {
		_ = common.UnmarshalJsonStr(job.OutputMetaJSON, &resp.OutputMeta)
	}
	if job.Status == JobStatusSucceeded {
		baseOutput := "/api/mowan/workspace/media/jobs/" + job.ID + "/output"
		resp.OutputURL = middleware.SignWorkspaceMediaURL(baseOutput, job.UserID)
		resp.DownloadURL = middleware.SignWorkspaceMediaURL(baseOutput+"?download=1", job.UserID)
	}
	return resp
}

func writeMediaError(c *gin.Context, err error) {
	var msg *common.Message
	if errors.As(err, &msg) {
		common.ApiErrorStatus(c, http.StatusBadRequest, msg)
		return
	}
	common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Media processing request failed"))
}

func HandleListOperations(c *gin.Context) {
	if c.GetInt("id") <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	common.ApiSuccess(c, gin.H{
		"operations": ListOperations(),
		"limits": gin.H{
			"max_image_bytes":          MaxImageInputBytes,
			"max_audio_bytes":          MaxAudioInputBytes,
			"max_video_bytes":          MaxVideoInputBytes,
			"max_video_duration_sec":   MaxVideoDurationSec,
			"max_gif_duration_sec":     MaxGifDurationSec,
			"max_reverse_duration_sec": MaxReverseDurationSec,
			"min_image_dim":            MinImageDim,
			"max_image_dim":            MaxImageDim,
			"max_join_inputs":          MaxJoinInputs,
		},
	})
}

func HandleCreateJob(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}

	contentType := strings.ToLower(c.GetHeader("Content-Type"))
	var input SubmitJobInput
	input.UserID = userID

	if strings.HasPrefix(contentType, "multipart/form-data") {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxVideoInputBytes+2*1024*1024)
		if err := c.Request.ParseMultipartForm(32 << 20); err != nil {
			writeMediaError(c, common.NewMessage("Invalid multipart media upload payload"))
			return
		}
		input.Operation = strings.TrimSpace(c.PostForm("operation"))
		input.ConversationID = strings.TrimSpace(c.PostForm("conversation_id"))
		input.SourceOrigin = strings.TrimSpace(c.PostForm("source_origin"))
		input.Sync = strings.EqualFold(strings.TrimSpace(c.PostForm("sync")), "true") || c.PostForm("sync") == "1"

		if rawParams := strings.TrimSpace(c.PostForm("params")); rawParams != "" {
			if err := common.UnmarshalJsonStr(rawParams, &input.Params); err != nil {
				writeMediaError(c, common.NewMessage("Invalid params JSON"))
				return
			}
		}
		if rawRefs := strings.TrimSpace(c.PostForm("input_refs")); rawRefs != "" {
			if err := common.UnmarshalJsonStr(rawRefs, &input.InputRefs); err != nil {
				writeMediaError(c, common.NewMessage("Invalid input_refs JSON"))
				return
			}
		}

		form := c.Request.MultipartForm
		if form != nil {
			fileHeaders := append(form.File["files"], form.File["file"]...)
			if len(fileHeaders) > MaxJoinInputs {
				writeMediaError(c, msgf("At most %d files may be uploaded per job", MaxJoinInputs))
				return
			}
			for _, fh := range fileHeaders {
				if fh.Size > MaxVideoInputBytes {
					writeMediaError(c, common.NewMessage("Uploaded file exceeds 300 MB limit"))
					return
				}
				f, err := fh.Open()
				if err != nil {
					writeMediaError(c, common.NewMessage("Failed to read uploaded file"))
					return
				}
				data, readErr := io.ReadAll(io.LimitReader(f, MaxVideoInputBytes+1))
				_ = f.Close()
				if readErr != nil || int64(len(data)) > MaxVideoInputBytes {
					writeMediaError(c, common.NewMessage("Failed to read uploaded file or size limit exceeded"))
					return
				}
				input.UploadedFiles = append(input.UploadedFiles, UploadedInput{
					FileName: fh.Filename,
					Data:     data,
				})
			}
		}
	} else {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024*1024)
		var req struct {
			Operation      string          `json:"operation"`
			ConversationID string          `json:"conversation_id"`
			SourceOrigin   string          `json:"source_origin"`
			Params         OperationParams `json:"params"`
			InputRefs      []InputRef      `json:"input_refs"`
			Sync           bool            `json:"sync"`
		}
		if err := common.DecodeJson(c.Request.Body, &req); err != nil {
			writeMediaError(c, common.NewMessage("Invalid JSON media job request"))
			return
		}
		input.Operation = req.Operation
		input.ConversationID = req.ConversationID
		input.SourceOrigin = req.SourceOrigin
		input.Params = req.Params
		input.InputRefs = req.InputRefs
		input.Sync = req.Sync
	}

	job, err := DefaultWorker().SubmitJob(c.Request.Context(), model.DB, input)
	if err != nil {
		writeMediaError(c, err)
		return
	}
	common.ApiSuccess(c, toJobResponse(job))
}

func HandleListJobs(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	limit := 50
	if rawLimit := strings.TrimSpace(c.Query("limit")); rawLimit != "" {
		if n, err := strconv.Atoi(rawLimit); err == nil && n >= 1 && n <= 200 {
			limit = n
		}
	}
	q := model.DB.WithContext(c.Request.Context()).Where("user_id = ?", userID)
	if convID := strings.TrimSpace(c.Query("conversation_id")); convID != "" {
		q = q.Where("conversation_id = ?", convID)
	}
	if op := strings.TrimSpace(c.Query("operation")); op != "" {
		q = q.Where("operation = ?", op)
	}
	if st := strings.TrimSpace(c.Query("status")); st != "" {
		q = q.Where("status = ?", st)
	}
	var rows []MediaJob
	if err := q.Order("created_at desc, id desc").Limit(limit).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load media processing history"))
		return
	}
	items := make([]MediaJobResponse, 0, len(rows))
	for i := range rows {
		items = append(items, toJobResponse(&rows[i]))
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func HandleGetJob(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	jobID := strings.TrimSpace(c.Param("id"))
	var job MediaJob
	if err := model.DB.WithContext(c.Request.Context()).First(&job, "id = ? AND user_id = ?", jobID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Media job not found"))
		return
	}
	common.ApiSuccess(c, toJobResponse(&job))
}

func HandleServeJobOutput(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	jobID := strings.TrimSpace(c.Param("id"))
	if jobID == "" || strings.ContainsAny(jobID, "/\\.") {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	var job MediaJob
	if err := model.DB.WithContext(c.Request.Context()).First(&job, "id = ?", jobID).Error; err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	if job.UserID != userID {
		c.AbortWithStatus(http.StatusForbidden)
		return
	}
	if job.Status != JobStatusSucceeded {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}

	fullPath, err := DefaultWorker().ResolveJobOutputPath(&job)
	if err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	f, err := os.Open(fullPath)
	if err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	defer f.Close()

	st, err := f.Stat()
	if err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	if job.OutputMime != "" {
		c.Header("Content-Type", job.OutputMime)
	}
	if c.Query("download") == "1" || strings.EqualFold(c.Query("download"), "true") {
		fname := job.OutputFilename
		if fname == "" {
			fname = job.ID
		}
		ascii := safeASCIIFilenameRe.ReplaceAllString(fname, "_")
		c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, ascii, url.PathEscape(fname)))
	}
	http.ServeContent(c.Writer, c.Request, job.OutputFilename, st.ModTime(), f)
}

func HandleSaveJobToAssets(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	jobID := strings.TrimSpace(c.Param("id"))
	assetID, assetURL, err := DefaultWorker().SaveJobToAssets(c.Request.Context(), model.DB, userID, jobID)
	if err != nil {
		writeMediaError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"job_id":    jobID,
		"asset_id":  assetID,
		"asset_url": assetURL,
	})
}

func HandleCancelJob(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	jobID := strings.TrimSpace(c.Param("id"))
	job, cancelled, err := DefaultWorker().CancelJob(c.Request.Context(), model.DB, userID, jobID)
	if err != nil {
		if errors.Is(err, ErrMediaJobNotFound) {
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Media job not found"))
			return
		}
		writeMediaError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"cancelled": cancelled,
		"job":       toJobResponse(job),
	})
}

func HandleDeleteJob(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	jobID := strings.TrimSpace(c.Param("id"))
	if err := DefaultWorker().CancelOrDeleteJob(c.Request.Context(), model.DB, userID, jobID); err != nil {
		writeMediaError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true, "id": jobID})
}

func HandleChatExecute(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2*1024*1024)
	var req ChatMediaCommandRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeMediaError(c, common.NewMessage("Invalid chat media command payload"))
		return
	}
	res, err := ExecuteChatMediaCommand(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeMediaError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"job":             toJobResponse(res.Job),
		"bound_targets":   res.BoundTargets,
		"source_origin":   res.SourceOrigin,
		"output_url":      res.OutputURL,
		"download_url":    res.DownloadURL,
		"output_mime":     res.OutputMime,
		"output_meta":     res.OutputMeta,
		"conversation_id": res.ConversationID,
	})
}
