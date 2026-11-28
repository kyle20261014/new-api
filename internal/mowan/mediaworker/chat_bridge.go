package mediaworker

import (
	"context"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"gorm.io/gorm"
)

// ChatMediaTarget represents a media artifact present in a conversation — either
// a user-uploaded attachment (`chat_attachment`) or an AI-generated image/video/audio
// result from an earlier turn (`chat_generated`). (Spec A11)
type ChatMediaTarget struct {
	ID           string `json:"id"`
	SourceOrigin string `json:"source_origin"` // chat_attachment | chat_generated
	TurnID       string `json:"turn_id,omitempty"`
	MessageID    string `json:"message_id,omitempty"`
	MediaType    string `json:"media_type"` // image | video | audio
	FileName     string `json:"file_name"`
	MimeType     string `json:"mime_type,omitempty"`
	URL          string `json:"url,omitempty"`
	RefKind      string `json:"ref_kind,omitempty"` // upload | job | asset | chat_attachment | chat_generated
	RefID        string `json:"ref_id,omitempty"`
	CreatedAt    int64  `json:"created_at,omitempty"`
}

type ChatTargetSelector struct {
	TargetIDs       []string `json:"target_ids,omitempty"`
	PreferredOrigin string   `json:"preferred_origin,omitempty"` // "" | chat_attachment | chat_generated
}

type ChatMediaCommandRequest struct {
	ConversationID string             `json:"conversation_id"`
	Operation      string             `json:"operation"`
	Params         OperationParams    `json:"params"`
	Targets        []ChatMediaTarget  `json:"targets"`
	Selector       ChatTargetSelector `json:"selector"`
	UploadedFiles  []UploadedInput    `json:"-"`
}

type ChatMediaCommandResult struct {
	Job            *MediaJob         `json:"job"`
	BoundTargets   []ChatMediaTarget `json:"bound_targets"`
	SourceOrigin   string            `json:"source_origin"`
	OutputURL      string            `json:"output_url"`
	DownloadURL    string            `json:"download_url"`
	OutputMime     string            `json:"output_mime"`
	OutputMeta     map[string]any    `json:"output_meta,omitempty"`
	ConversationID string            `json:"conversation_id"`
}

// ResolveChatMediaTargets deterministically binds media targets for a requested operation
// across BOTH user-uploaded `chat_attachment` AND AI-generated `chat_generated` items in
// the conversation. Used directly by HTTP `/chat-execute` and Wave 3 `agentkit` tool calls.
func ResolveChatMediaTargets(operation string, candidates []ChatMediaTarget, selector ChatTargetSelector) ([]ChatMediaTarget, error) {
	spec, ok := GetOperationSpec(operation)
	if !ok {
		return nil, msgf("Unsupported media operation: %s", operation)
	}
	if len(candidates) == 0 {
		return nil, msgf("No chat media targets available for operation %s", spec.ID)
	}

	normalized := make([]ChatMediaTarget, 0, len(candidates))
	byID := make(map[string]ChatMediaTarget, len(candidates))
	for _, t := range candidates {
		t.MediaType = strings.ToLower(strings.TrimSpace(t.MediaType))
		origin := strings.ToLower(strings.TrimSpace(t.SourceOrigin))
		if origin != SourceOriginChatAttachment && origin != SourceOriginChatGenerated {
			origin = SourceOriginChatAttachment
		}
		t.SourceOrigin = origin
		normalized = append(normalized, t)
		if t.ID != "" {
			byID[t.ID] = t
		}
	}

	// 1. Explicit target IDs take priority (works across both origins and mixed pairs like dub/bgm)
	if len(selector.TargetIDs) > 0 {
		chosen := make([]ChatMediaTarget, 0, len(selector.TargetIDs))
		for _, id := range selector.TargetIDs {
			item, found := byID[strings.TrimSpace(id)]
			if !found {
				return nil, msgf("Chat media target %s not found in conversation", id)
			}
			chosen = append(chosen, item)
		}
		if err := validateBoundTargetsForOp(spec, chosen); err != nil {
			return nil, err
		}
		return chosen, nil
	}

	// 2. Sort candidates by recency (newest first), keeping preferred origin first on ties
	prefOrigin := strings.ToLower(strings.TrimSpace(selector.PreferredOrigin))
	ranked := append([]ChatMediaTarget(nil), normalized...)
	sort.SliceStable(ranked, func(i, j int) bool {
		if prefOrigin != "" {
			iPref := ranked[i].SourceOrigin == prefOrigin
			jPref := ranked[j].SourceOrigin == prefOrigin
			if iPref != jPref {
				return iPref
			}
		}
		return ranked[i].CreatedAt > ranked[j].CreatedAt
	})

	// 3. Operation-specific matching
	if spec.SecondaryType != "" {
		var primary, secondary *ChatMediaTarget
		for i := range ranked {
			if primary == nil && matchesMediaKind(ranked[i].MediaType, spec.InputMedia) {
				primary = &ranked[i]
				continue
			}
			if secondary == nil && matchesMediaKind(ranked[i].MediaType, spec.SecondaryType) {
				secondary = &ranked[i]
			}
		}
		if primary == nil || secondary == nil {
			return nil, msgf("Operation %s requires both %s and %s targets in conversation", spec.ID, spec.InputMedia, spec.SecondaryType)
		}
		return []ChatMediaTarget{*primary, *secondary}, nil
	}

	if spec.MinInputs > 1 {
		var matched []ChatMediaTarget
		for _, item := range ranked {
			if matchesMediaKind(item.MediaType, spec.InputMedia) {
				matched = append(matched, item)
				if len(matched) == spec.MaxInputs {
					break
				}
			}
		}
		if len(matched) < spec.MinInputs {
			return nil, msgf("Operation %s requires at least %d %s targets", spec.ID, spec.MinInputs, spec.InputMedia)
		}
		return matched, nil
	}

	for _, item := range ranked {
		if matchesMediaKind(item.MediaType, spec.InputMedia) {
			return []ChatMediaTarget{item}, nil
		}
	}
	return nil, msgf("No compatible %s target found in conversation for %s", spec.InputMedia, spec.ID)
}

func matchesMediaKind(actual, required string) bool {
	if required == "any" || required == "" {
		return actual == "image" || actual == "video" || actual == "audio"
	}
	return actual == required
}

func validateBoundTargetsForOp(spec OperationSpec, chosen []ChatMediaTarget) error {
	if len(chosen) < spec.MinInputs || len(chosen) > spec.MaxInputs {
		return msgf("Operation %s requires between %d and %d targets", spec.ID, spec.MinInputs, spec.MaxInputs)
	}
	if !matchesMediaKind(chosen[0].MediaType, spec.InputMedia) {
		return msgf("Primary target must be %s for operation %s", spec.InputMedia, spec.ID)
	}
	if spec.SecondaryType != "" && len(chosen) >= 2 && !matchesMediaKind(chosen[1].MediaType, spec.SecondaryType) {
		return msgf("Secondary target must be %s for operation %s", spec.SecondaryType, spec.ID)
	}
	return nil
}

// ExecuteChatMediaCommand resolves bidirectional conversation media targets (`chat_attachment`
// and/or `chat_generated`), executes the controlled ffmpeg job, records it in `mowan_media_jobs`,
// and returns a structured card result ready for inline chat rendering.
func ExecuteChatMediaCommand(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	req ChatMediaCommandRequest,
) (*ChatMediaCommandResult, error) {
	w := DefaultWorker()

	var bound []ChatMediaTarget
	var refs []InputRef
	sourceOrigin := SourceOriginChatAttachment

	if len(req.Targets) > 0 {
		var err error
		bound, err = ResolveChatMediaTargets(req.Operation, req.Targets, req.Selector)
		if err != nil {
			return nil, err
		}
		sourceOrigin = bound[0].SourceOrigin
		for _, t := range bound {
			refKind := strings.TrimSpace(t.RefKind)
			if refKind == "" {
				refKind = t.SourceOrigin
			}
			refID := strings.TrimSpace(t.RefID)
			if refID == "" {
				refID = t.ID
			}
			refs = append(refs, InputRef{
				Kind:     refKind,
				ID:       refID,
				FileName: t.FileName,
				MimeType: t.MimeType,
			})
		}
	}

	job, err := w.SubmitJob(ctx, db, SubmitJobInput{
		UserID:         userID,
		ConversationID: req.ConversationID,
		SourceOrigin:   sourceOrigin,
		Operation:      req.Operation,
		Params:         req.Params,
		InputRefs:      refs,
		UploadedFiles:  req.UploadedFiles,
		Sync:           true,
	})
	if err != nil {
		return nil, err
	}
	if job.Status != JobStatusSucceeded {
		return nil, common.NewMessage(job.ErrorMessage)
	}

	var parsedMeta map[string]any
	if strings.TrimSpace(job.OutputMetaJSON) != "" {
		_ = common.UnmarshalJsonStr(job.OutputMetaJSON, &parsedMeta)
	}

	baseOutputURL := "/api/mowan/workspace/media/jobs/" + job.ID + "/output"
	return &ChatMediaCommandResult{
		Job:            job,
		BoundTargets:   bound,
		SourceOrigin:   job.SourceOrigin,
		OutputURL:      middleware.SignWorkspaceMediaURL(baseOutputURL, job.UserID),
		DownloadURL:    middleware.SignWorkspaceMediaURL(baseOutputURL+"?download=1", job.UserID),
		OutputMime:     job.OutputMime,
		OutputMeta:     parsedMeta,
		ConversationID: job.ConversationID,
	}, nil
}
