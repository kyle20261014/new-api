package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

var registerWorkspaceIntegrationsOnce sync.Once

// RegisterWorkspaceIntegrations wires the cross-child integration seams between
// Wave-2 `cloud-chat-and-assets` (`mowan_workspace_assets` / `BlobStore`),
// Wave-2 `docmedia-sidecar-and-processing` (`mediaworker`, `docproc`), and the
// gateway runtime database. Called once from router/mowan-router.go before route snapshots.
func RegisterWorkspaceIntegrations() {
	registerWorkspaceIntegrationsOnce.Do(func() {
		WireWorkspaceIntegrations(
			func() *gorm.DB { return model.DB },
			workspace.DefaultBlobStore,
			mediaworker.DefaultWorker(),
			docproc.DefaultEngine(),
		)
	})
}

// WireWorkspaceIntegrations binds explicit cross-child callbacks onto the supplied
// mediaworker.Worker and docproc.HybridEngine instances. Exposed for deterministic
// parent-integration tests without mutating global singletons.
func WireWorkspaceIntegrations(
	dbProvider func() *gorm.DB,
	storeProvider func() workspace.BlobStore,
	worker *mediaworker.Worker,
	engine *docproc.HybridEngine,
) {
	resolveStore := func() workspace.BlobStore {
		if storeProvider != nil {
			if st := storeProvider(); st != nil {
				return st
			}
		}
		return workspace.DefaultBlobStore()
	}

	if worker != nil {
		worker.SetSaveToAssetLibraryFunc(func(ctx context.Context, db *gorm.DB, userID int, job *mediaworker.MediaJob, localFilePath string) (string, string, error) {
			if db == nil && dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 || job == nil {
				return "", "", common.NewMessage("Unauthorized")
			}

			f, err := os.Open(localFilePath)
			if err != nil {
				return "", "", common.NewMessage("Processed media file is unavailable")
			}
			data, readErr := io.ReadAll(io.LimitReader(f, mediaworker.MaxVideoInputBytes+1))
			_ = f.Close()
			if readErr != nil {
				return "", "", common.NewMessage("Failed to read processed media output")
			}
			if len(data) == 0 {
				return "", "", common.NewMessage("Processed media output is empty")
			}
			if int64(len(data)) > mediaworker.MaxVideoInputBytes {
				return "", "", common.NewMessage("Processed media output exceeds 300 MB limit")
			}

			filename := strings.TrimSpace(job.OutputFilename)
			if filename == "" {
				filename = filepath.Base(localFilePath)
			}
			name := filename
			if name == "" || name == "." || name == "/" {
				name = fmt.Sprintf("media-%s-%s", job.Operation, job.ID)
			}

			saved, err := workspace.SaveAssetRecord(ctx, db, resolveStore(), workspace.SaveAssetInput{
				UserID:              userID,
				Filename:            filename,
				DeclaredContentType: job.OutputMime,
				Name:                name,
				Description:         fmt.Sprintf("Processed media (%s)", job.Operation),
				Meta: map[string]any{
					"source":          "mediaworker",
					"media_job_id":    job.ID,
					"operation":       job.Operation,
					"source_origin":   job.SourceOrigin,
					"conversation_id": job.ConversationID,
				},
				Data: data,
			})
			if err != nil {
				return "", "", err
			}
			return saved.ID, workspace.AssetContentURL(saved.ID), nil
		})

		worker.SetResolveAssetPathFunc(func(ctx context.Context, db *gorm.DB, userID int, ref mediaworker.InputRef) (string, string, string, error) {
			if db == nil && dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 {
				return "", "", "", common.NewMessage("Unauthorized")
			}

			cleanID := normalizeMediaAssetRefID(ref.ID)
			if cleanID == "" || strings.ContainsAny(cleanID, `/\.`) {
				return "", "", "", common.NewMessage("Invalid referenced asset identifier")
			}

			// 1. Primary path: resolve owner-verified record from mowan_workspace_assets + BlobStore.
			asset, data, err := workspace.ReadAssetBytes(ctx, db, resolveStore(), userID, cleanID, mediaworker.MaxVideoInputBytes)
			if err == nil && asset != nil {
				if asset.Kind == "text" {
					return "", "", "", common.NewMessage("Text assets cannot be processed as audio, video, or image media")
				}
				stagedPath, stageErr := writeManagedResolvedMediaTemp(worker.StorageRoot, userID, asset, data)
				if stageErr != nil {
					return "", "", "", stageErr
				}
				fileName := strings.TrimSpace(asset.Name)
				if fileName == "" {
					fileName = asset.ID + asset.FileExt
				} else if filepath.Ext(fileName) == "" && asset.FileExt != "" {
					fileName += asset.FileExt
				}
				return stagedPath, fileName, asset.MimeType, nil
			}

			// Explicitly block cross-user access when the asset ID exists under another account.
			var foreignCount int64
			if cErr := db.WithContext(ctx).Model(&workspace.WorkspaceAsset{}).Where("id = ?", cleanID).Count(&foreignCount).Error; cErr == nil && foreignCount > 0 {
				return "", "", "", common.NewMessage("Referenced asset belongs to another user")
			}

			// 2. Fallback: allow resolving owner-verified workspace uploads or completed media jobs
			// passed through chat_attachment / chat_generated references.
			var up workspace.WorkspaceUpload
			if uErr := db.WithContext(ctx).First(&up, "id = ? AND user_id = ?", cleanID, userID).Error; uErr == nil {
				if resolved, rErr := workspace.ResolveUploadFilePath(&up); rErr == nil {
					return resolved, up.ID + filepath.Ext(up.RelPath), up.MimeType, nil
				}
			}

			var prev mediaworker.MediaJob
			if jErr := db.WithContext(ctx).First(&prev, "id = ? AND user_id = ? AND status = ?", cleanID, userID, mediaworker.JobStatusSucceeded).Error; jErr == nil {
				if resolved, rErr := worker.ResolveJobOutputPath(&prev); rErr == nil {
					return resolved, prev.OutputFilename, prev.OutputMime, nil
				}
			}

			return "", "", "", common.NewMessage("Referenced asset not found or access denied")
		})
	}

	if engine != nil {
		engine.SetSaveAssetFunc(func(ctx context.Context, userID int, filename, mimeType string, data []byte) (string, string, error) {
			var db *gorm.DB
			if dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 {
				return "", "", common.NewMessage("Unauthorized")
			}
			saved, err := workspace.SaveAssetRecord(ctx, db, resolveStore(), workspace.SaveAssetInput{
				UserID:              userID,
				Filename:            filename,
				DeclaredContentType: mimeType,
				Name:                filename,
				Description:         "Generated workspace document",
				Meta: map[string]any{
					"source": "docproc",
				},
				Data: data,
			})
			if err != nil {
				return "", "", err
			}
			return saved.ID, workspace.AssetContentURL(saved.ID), nil
		})
	}
}

func normalizeMediaAssetRefID(raw string) string {
	id := strings.TrimSpace(raw)
	for _, prefix := range []string{"asset:", "chat_attachment:", "chat_generated:"} {
		if strings.HasPrefix(strings.ToLower(id), prefix) {
			id = strings.TrimSpace(id[len(prefix):])
			break
		}
	}
	return id
}

func writeManagedResolvedMediaTemp(storageRoot string, userID int, asset *workspace.WorkspaceAsset, data []byte) (string, error) {
	resolvedDir := filepath.Join(storageRoot, mediaworker.ManagedResolvedSubdir)
	if err := os.MkdirAll(resolvedDir, 0o700); err != nil {
		return "", fmt.Errorf("create resolved media staging dir: %w", err)
	}
	sweepStaleResolvedMediaTemps(resolvedDir, 15*time.Minute)

	ext := strings.ToLower(strings.TrimSpace(asset.FileExt))
	if ext == "" || strings.ContainsAny(ext, `/\ `) || !strings.HasPrefix(ext, ".") {
		ext = ".bin"
	}
	randPart := strings.ReplaceAll(common.GetUUID(), "-", "")
	target := filepath.Join(resolvedDir, fmt.Sprintf("u%d_%s%s", userID, randPart, ext))
	safePath, err := mediaworker.ValidateManagedPath(storageRoot, target)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(safePath, data, 0o600); err != nil {
		return "", fmt.Errorf("stage resolved workspace asset: %w", err)
	}
	return safePath, nil
}

func sweepStaleResolvedMediaTemps(dir string, maxAge time.Duration) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-maxAge)
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		if info, iErr := entry.Info(); iErr == nil && info.ModTime().Before(cutoff) {
			_ = os.Remove(filepath.Join(dir, entry.Name()))
		}
	}
}
