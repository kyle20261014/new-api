package workspace

import (
	"context"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type WorkItem struct {
	Key       string `json:"key"`
	Kind      string `json:"kind"` // video | image | audio
	Title     string `json:"title"`
	ModelName string `json:"model_name"`
	URL       string `json:"url"`
	CreatedAt int64  `json:"created_at"`
	Source    string `json:"source"` // task | asset | generation
}

type WorksProviderFunc func(ctx context.Context, db *gorm.DB, userID int) ([]WorkItem, error)
type WorksDeleterFunc func(ctx context.Context, db *gorm.DB, userID int, keys []string) error

var (
	worksHooksMu   sync.RWMutex
	worksProviders []WorksProviderFunc
	worksDeleters  []WorksDeleterFunc
)

// RegisterWorksProvider allows Wave 2/3 packages (assets, generations) to surface
// user media works inside the Profile Center "My Works" feed without coupling.
func RegisterWorksProvider(fn WorksProviderFunc) {
	if fn == nil {
		return
	}
	worksHooksMu.Lock()
	defer worksHooksMu.Unlock()
	worksProviders = append(worksProviders, fn)
}

// RegisterWorksDeleter allows Wave 2/3 packages to delete backing records when
// a user batch-deletes works in Profile Center.
func RegisterWorksDeleter(fn WorksDeleterFunc) {
	if fn == nil {
		return
	}
	worksHooksMu.Lock()
	defer worksHooksMu.Unlock()
	worksDeleters = append(worksDeleters, fn)
}

func inferTaskWorkKind(t *model.Task) string {
	if t == nil {
		return ""
	}
	platform := strings.ToLower(string(t.Platform))
	action := strings.ToLower(t.Action)
	modelName := strings.ToLower(t.Properties.OriginModelName)
	if modelName == "" {
		modelName = strings.ToLower(t.Properties.UpstreamModelName)
	}
	if t.Platform == constant.TaskPlatformSuno ||
		strings.Contains(platform, "suno") ||
		strings.Contains(platform, "music") ||
		strings.Contains(platform, "audio") ||
		strings.Contains(action, "song") ||
		strings.Contains(action, "music") ||
		strings.Contains(action, "audio") ||
		strings.Contains(modelName, "suno") ||
		strings.Contains(modelName, "music") ||
		strings.Contains(modelName, "tts") ||
		strings.Contains(modelName, "audio") {
		return "audio"
	}
	if strings.Contains(platform, "mj") ||
		strings.Contains(platform, "midjourney") ||
		strings.Contains(platform, "image") ||
		strings.Contains(action, "imagine") ||
		strings.Contains(action, "image") ||
		strings.Contains(modelName, "flux") ||
		strings.Contains(modelName, "image") ||
		strings.Contains(modelName, "dall-e") ||
		strings.Contains(modelName, "seedream") ||
		strings.Contains(modelName, "imagen") {
		return "image"
	}
	return "video"
}

func resolveTaskWorkURL(t *model.Task, kind string) string {
	if t == nil || !t.ResultRetrievable() {
		return ""
	}
	artifactKey := "video"
	if kind == "audio" {
		artifactKey = "audio"
	} else if kind == "image" {
		artifactKey = "image"
	}
	if built, err := service.BuildTaskArtifactContentURL(t.TaskID, artifactKey); err == nil && built != "" {
		return built
	}
	raw := strings.TrimSpace(t.GetResultURL())
	if strings.HasPrefix(raw, "http://") || strings.HasPrefix(raw, "https://") || strings.HasPrefix(raw, "/") {
		return raw
	}
	return ""
}

func ListUserWorks(ctx context.Context, db *gorm.DB, userID int, kindFilter, rangeFilter string) ([]WorkItem, error) {
	if db == nil || userID <= 0 {
		return []WorkItem{}, nil
	}
	if !slices.Contains([]string{"all", "video", "image", "audio"}, kindFilter) {
		kindFilter = "all"
	}
	if !slices.Contains([]string{"all", "7d", "30d"}, rangeFilter) {
		rangeFilter = "all"
	}
	var cutoff int64
	now := time.Now().Unix()
	if rangeFilter == "7d" {
		cutoff = now - 7*86400
	} else if rangeFilter == "30d" {
		cutoff = now - 30*86400
	}

	var hiddenRows []WorkspaceHiddenWork
	_ = db.WithContext(ctx).Where("user_id = ?", userID).Find(&hiddenRows).Error
	hiddenSet := make(map[string]struct{}, len(hiddenRows))
	for _, row := range hiddenRows {
		hiddenSet[row.WorkKey] = struct{}{}
	}

	var tasks []*model.Task
	taskQuery := db.WithContext(ctx).Where("user_id = ? AND status = ?", userID, model.TaskStatusSuccess)
	if cutoff > 0 {
		taskQuery = taskQuery.Where("(finish_time >= ? OR submit_time >= ? OR created_at >= ?)", cutoff, cutoff, cutoff)
	}
	_ = taskQuery.Order("id desc").Limit(200).Find(&tasks).Error

	items := make([]WorkItem, 0, len(tasks))
	for _, task := range tasks {
		if task == nil || !task.ResultRetrievable() {
			continue
		}
		key := "task:" + task.TaskID
		if _, hidden := hiddenSet[key]; hidden {
			continue
		}
		kind := inferTaskWorkKind(task)
		if kindFilter != "all" && kind != kindFilter {
			continue
		}
		ts := task.FinishTime
		if ts <= 0 {
			ts = task.SubmitTime
		}
		if ts <= 0 {
			ts = task.CreatedAt
		}
		if cutoff > 0 && ts < cutoff {
			continue
		}
		title := strings.TrimSpace(task.Properties.Input)
		modelName := strings.TrimSpace(task.Properties.OriginModelName)
		if modelName == "" {
			modelName = strings.TrimSpace(task.Properties.UpstreamModelName)
		}
		if title == "" {
			if modelName != "" {
				title = modelName
			} else {
				title = task.TaskID
			}
		} else if len([]rune(title)) > 48 {
			title = string([]rune(title)[:48])
		}
		items = append(items, WorkItem{
			Key:       key,
			Kind:      kind,
			Title:     title,
			ModelName: modelName,
			URL:       resolveTaskWorkURL(task, kind),
			CreatedAt: ts,
			Source:    "task",
		})
	}

	worksHooksMu.RLock()
	providers := append([]WorksProviderFunc(nil), worksProviders...)
	worksHooksMu.RUnlock()
	for _, fn := range providers {
		extra, err := fn(ctx, db, userID)
		if err != nil {
			continue
		}
		for _, item := range extra {
			if _, hidden := hiddenSet[item.Key]; hidden {
				continue
			}
			if kindFilter != "all" && item.Kind != kindFilter {
				continue
			}
			if cutoff > 0 && item.CreatedAt < cutoff {
				continue
			}
			items = append(items, item)
		}
	}

	sort.SliceStable(items, func(i, j int) bool {
		return items[i].CreatedAt > items[j].CreatedAt
	})
	for i := range items {
		if items[i].URL != "" {
			items[i].URL = middleware.SignWorkspaceMediaURL(items[i].URL, userID)
		}
	}
	return items, nil
}

func BatchDeleteUserWorks(ctx context.Context, db *gorm.DB, userID int, keys []string) (int, error) {
	if db == nil || userID <= 0 || len(keys) == 0 {
		return 0, nil
	}
	cleanKeys := make([]string, 0, len(keys))
	seen := make(map[string]struct{}, len(keys))
	for _, k := range keys {
		trimmed := strings.TrimSpace(k)
		if trimmed == "" || len(trimmed) > 190 {
			continue
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		cleanKeys = append(cleanKeys, trimmed)
		if len(cleanKeys) >= 200 {
			break
		}
	}
	if len(cleanKeys) == 0 {
		return 0, nil
	}

	rows := make([]WorkspaceHiddenWork, 0, len(cleanKeys))
	now := time.Now().Unix()
	for _, k := range cleanKeys {
		rows = append(rows, WorkspaceHiddenWork{
			UserID:    userID,
			WorkKey:   k,
			DeletedAt: now,
		})
	}
	if err := db.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&rows).Error; err != nil {
		return 0, err
	}

	worksHooksMu.RLock()
	deleters := append([]WorksDeleterFunc(nil), worksDeleters...)
	worksHooksMu.RUnlock()
	for _, fn := range deleters {
		_ = fn(ctx, db, userID, cleanKeys)
	}
	return len(cleanKeys), nil
}
