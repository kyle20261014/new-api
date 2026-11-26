package workspace

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/internal/mowan/smartrouting"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"gorm.io/gorm"
)

type AttachmentLimits struct {
	MaxCount       int      `json:"max_count"`
	MaxImageCount  int      `json:"max_image_count"`
	MaxDocCount    int      `json:"max_doc_count"`
	MaxSingleMB    int      `json:"max_single_mb"`
	MaxTotalMB     int      `json:"max_total_mb"`
	SupportedTypes []string `json:"supported_types"`
}

type WorkspaceModelItem struct {
	ModelName              string               `json:"model_name"`
	DisplayName            string               `json:"display_name"`
	Category               string               `json:"category"` // chat | image | video | audio
	Vendor                 string               `json:"vendor"`
	IconURL                string               `json:"icon_url"`
	Summary                string               `json:"summary"`
	GuideMarkdown          string               `json:"guide_markdown"`
	IsNew                  bool                 `json:"is_new"`
	SortOrder              int                  `json:"sort_order"`
	ParamSchema            common.RawMessage    `json:"param_schema,omitempty"`
	SuccessRate            *float64             `json:"success_rate"` // 0..100, null when 0 samples
	Samples24h             int64                `json:"samples_24h"`
	LatencyMS              *float64             `json:"latency_ms"` // null when 0 samples
	ResponseSamples1h      int64                `json:"response_samples_1h"`
	SelectableChannelCount int                  `json:"selectable_channel_count"`
	Quote                  service.CatalogQuote `json:"quote"`
	AttachmentLimits       AttachmentLimits     `json:"attachment_limits"`
}

type VendorCountItem struct {
	Vendor string `json:"vendor"`
	Count  int    `json:"count"`
}

type WorkspaceChannelItem struct {
	ID                int                  `json:"id"`
	Name              string               `json:"name"`
	Group             string               `json:"group"`
	Vendor            string               `json:"vendor"`
	Health            string               `json:"health"`
	Participating     bool                 `json:"participating"`
	PriorityRank      int                  `json:"priority_rank"`
	SuccessRate       *float64             `json:"success_rate"` // 0..100, null when 0 samples
	Samples24h        int64                `json:"samples_24h"`
	LatencyMS         *float64             `json:"latency_ms"` // null when 0 samples
	ResponseSamples1h int64                `json:"response_samples_1h"`
	ResponseKind      string               `json:"response_kind"`
	DiagnosticStatus  string               `json:"diagnostic_status,omitempty"`
	DiagnosticAt      *int64               `json:"diagnostic_at,omitempty"`
	Quote             service.CatalogQuote `json:"quote"`
}

type ModelRoutingView struct {
	Model                  string                 `json:"model"`
	Strategy               string                 `json:"strategy"` // balanced | price | speed | success | manual
	AutoStrategy           string                 `json:"auto_strategy"`
	ManualChannelID        *int                   `json:"manual_channel_id"`
	ExcludedChannelIDs     []int                  `json:"excluded_channel_ids"`
	ParticipatingIDs       []int                  `json:"participating_channel_ids"`
	SelectableChannelCount int                    `json:"selectable_channel_count"`
	EffectiveFirstChannel  *WorkspaceChannelItem  `json:"effective_first_channel"`
	Channels               []WorkspaceChannelItem `json:"channels"`
}

type SaveRoutingInput struct {
	Model                   string `json:"model"`
	Strategy                string `json:"strategy"`
	ManualChannelID         *int   `json:"manual_channel_id"`
	ExcludedChannelIDs      []int  `json:"excluded_channel_ids"`
	ParticipatingChannelIDs []int  `json:"participating_channel_ids"`
	HasParticipatingList    bool   `json:"-"`
}

type ResolvedUserRouting struct {
	Model                  string
	Strategy               string
	ManualChannelID        *int
	ParticipatingChannels  []int
	OrderedCandidateGroups []string
}

func inferWorkspaceCategory(modelName, tags string, endpoints []constant.EndpointType, catalogCat string) string {
	switch catalogCat {
	case "image", "video", "audio":
		return catalogCat
	}
	tagTokens := strings.FieldsFunc(strings.ToLower(tags), func(r rune) bool {
		return r == ',' || r == ';' || r == '|' || unicode.IsSpace(r)
	})
	if slices.Contains(tagTokens, "video") || slices.Contains(tagTokens, "视频") || slices.Contains(tagTokens, "视频模型") {
		return "video"
	}
	if slices.Contains(tagTokens, "image") || slices.Contains(tagTokens, "图片") || slices.Contains(tagTokens, "图片模型") || slices.Contains(tagTokens, "绘图") {
		return "image"
	}
	if slices.Contains(tagTokens, "audio") || slices.Contains(tagTokens, "音频") || slices.Contains(tagTokens, "音频模型") || slices.Contains(tagTokens, "音乐") || slices.Contains(tagTokens, "语音") {
		return "audio"
	}
	for _, ep := range endpoints {
		if ep == constant.EndpointTypeOpenAIVideo {
			return "video"
		}
		if ep == constant.EndpointTypeImageGeneration {
			return "image"
		}
	}
	lower := strings.ToLower(modelName)
	for _, kw := range []string{"suno", "udio", "hailuo-music", "music-", "tts", "whisper", "cosyvoice", "speech", "audio"} {
		if strings.Contains(lower, kw) {
			return "audio"
		}
	}
	for _, kw := range []string{"sora", "veo", "kling", "vidu", "seedance", "wan2", "wan-", "pixverse", "runway", "luma", "hailuo", "jimeng-video", "cogvideo", "video"} {
		if strings.Contains(lower, kw) {
			return "video"
		}
	}
	for _, kw := range []string{"dall-e", "gpt-image", "flux", "midjourney", "mj_", "imagen", "seedream", "ideogram", "recraft", "stable-diffusion", "sdxl", "kolors"} {
		if strings.Contains(lower, kw) {
			return "image"
		}
	}
	return "chat"
}

func inferVendor(modelName string, channelTypes []int) string {
	lower := strings.ToLower(modelName)
	switch {
	case strings.HasPrefix(lower, "gpt-") || strings.HasPrefix(lower, "o1") || strings.HasPrefix(lower, "o3") || strings.HasPrefix(lower, "o4") || strings.Contains(lower, "dall-e") || strings.Contains(lower, "sora") || strings.Contains(lower, "whisper"):
		return "OpenAI"
	case strings.Contains(lower, "claude"):
		return "Anthropic"
	case strings.Contains(lower, "gemini") || strings.Contains(lower, "imagen") || strings.Contains(lower, "veo"):
		return "Google"
	case strings.Contains(lower, "deepseek"):
		return "DeepSeek"
	case strings.Contains(lower, "qwen") || strings.Contains(lower, "qwq") || strings.Contains(lower, "wan") || strings.Contains(lower, "cosyvoice"):
		return "阿里巴巴"
	case strings.Contains(lower, "doubao") || strings.Contains(lower, "seedream") || strings.Contains(lower, "seedance") || strings.Contains(lower, "jimeng"):
		return "字节跳动"
	case strings.Contains(lower, "kling"):
		return "快手"
	case strings.Contains(lower, "minimax") || strings.Contains(lower, "abab") || strings.Contains(lower, "hailuo"):
		return "MiniMax"
	case strings.Contains(lower, "glm") || strings.Contains(lower, "cogview") || strings.Contains(lower, "cogvideo"):
		return "智谱AI"
	case strings.Contains(lower, "kimi") || strings.Contains(lower, "moonshot"):
		return "月之暗面"
	case strings.Contains(lower, "grok"):
		return "xAI"
	case strings.Contains(lower, "suno"):
		return "Suno"
	case strings.Contains(lower, "midjourney") || strings.HasPrefix(lower, "mj"):
		return "MidJourney"
	case strings.Contains(lower, "vidu"):
		return "Vidu"
	case strings.Contains(lower, "pixverse"):
		return "PixVerse"
	case strings.Contains(lower, "flux"):
		return "Black Forest Labs"
	case strings.Contains(lower, "llama"):
		return "Meta"
	case strings.Contains(lower, "mistral") || strings.Contains(lower, "codestral"):
		return "Mistral"
	case strings.Contains(lower, "hunyuan"):
		return "腾讯"
	case strings.Contains(lower, "step"):
		return "阶跃星辰"
	}
	if slashIdx := strings.IndexByte(modelName, '/'); slashIdx > 0 {
		prefix := strings.TrimSpace(modelName[:slashIdx])
		if prefix != "" {
			return prefix
		}
	}
	if len(channelTypes) > 0 {
		switch channelTypes[0] {
		case constant.ChannelTypeOpenAI:
			return "OpenAI"
		case constant.ChannelTypeAnthropic:
			return "Anthropic"
		case constant.ChannelTypeGemini, constant.ChannelTypeVertexAi:
			return "Google"
		case constant.ChannelTypeDeepSeek:
			return "DeepSeek"
		case constant.ChannelTypeAli:
			return "阿里巴巴"
		case constant.ChannelTypeVolcEngine:
			return "字节跳动"
		case constant.ChannelTypeZhipu_v4:
			return "智谱AI"
		case constant.ChannelTypeMoonshot:
			return "月之暗面"
		case constant.ChannelTypeMiniMax:
			return "MiniMax"
		}
	}
	return "通用网关"
}

func defaultAttachmentLimits(category string, modelName string) AttachmentLimits {
	lower := strings.ToLower(modelName)
	switch category {
	case "image":
		return AttachmentLimits{
			MaxCount:       4,
			MaxImageCount:  4,
			MaxDocCount:    0,
			MaxSingleMB:    20,
			MaxTotalMB:     80,
			SupportedTypes: []string{"image"},
		}
	case "video":
		return AttachmentLimits{
			MaxCount:       4,
			MaxImageCount:  2,
			MaxDocCount:    0,
			MaxSingleMB:    100,
			MaxTotalMB:     300,
			SupportedTypes: []string{"image", "video", "audio"},
		}
	case "audio":
		return AttachmentLimits{
			MaxCount:       2,
			MaxImageCount:  0,
			MaxDocCount:    0,
			MaxSingleMB:    50,
			MaxTotalMB:     100,
			SupportedTypes: []string{"audio"},
		}
	default:
		types := []string{"image", "document", "text"}
		if strings.Contains(lower, "gemini") || strings.Contains(lower, "omni") || strings.Contains(lower, "gpt-4o") {
			types = []string{"image", "audio", "video", "document", "text"}
		}
		return AttachmentLimits{
			MaxCount:       10,
			MaxImageCount:  10,
			MaxDocCount:    10,
			MaxSingleMB:    100,
			MaxTotalMB:     300,
			SupportedTypes: types,
		}
	}
}

func defaultModelSummary(displayName, vendor, category string) string {
	switch category {
	case "image":
		return fmt.Sprintf("%s 图像生成与编辑模型，支持精细画幅与提示词控制。", vendor)
	case "video":
		return fmt.Sprintf("%s 视频生成模型，支持镜头调度与多模态参考。", vendor)
	case "audio":
		return fmt.Sprintf("%s 音频与语音创作模型，支持高保真音乐或语音合成。", vendor)
	default:
		return fmt.Sprintf("%s 提供的高性能对话与推理模型（%s）。", vendor, displayName)
	}
}

func roundPercent(ratio *float64) *float64 {
	if ratio == nil || math.IsNaN(*ratio) || math.IsInf(*ratio, 0) || *ratio < 0 {
		return nil
	}
	pct := *ratio * 100
	if pct > 100 {
		pct = 100
	}
	rounded := math.Round(pct*10) / 10
	return &rounded
}

func roundMS(val *float64) *float64 {
	if val == nil || math.IsNaN(*val) || math.IsInf(*val, 0) || *val < 0 {
		return nil
	}
	rounded := math.Round(*val)
	return &rounded
}

type permittedModelAccess struct {
	user          model.User
	usableGroups  []string
	modelGroups   map[string][]string
	modelChannels map[string][]*model.Channel
	channelGroups map[string]map[int]string
}

func loadPermittedModelAccess(ctx context.Context, db *gorm.DB, userID int, targetModel string) (*permittedModelAccess, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	var user model.User
	if err := db.WithContext(ctx).Select("id", "group", "status").First(&user, "id = ?", userID).Error; err != nil {
		return nil, err
	}
	if user.Status != common.UserStatusEnabled {
		return nil, errors.New("workspace_user_disabled")
	}
	usableGroups := make([]string, 0)
	for g := range service.GetUserUsableGroups(user.Group) {
		if g != "all" && service.IsUserSelectableGroup(user.Group, g) {
			usableGroups = append(usableGroups, g)
		}
	}
	sort.Strings(usableGroups)
	if len(usableGroups) == 0 && user.Group != "" {
		usableGroups = []string{user.Group}
	}

	var abilities []model.Ability
	q := db.WithContext(ctx).Where("enabled = ?", true)
	if targetModel != "" {
		q = q.Where("model = ?", targetModel)
	}
	if err := q.Find(&abilities).Error; err != nil {
		return nil, err
	}
	if len(abilities) == 0 {
		return &permittedModelAccess{
			user:          user,
			usableGroups:  usableGroups,
			modelGroups:   map[string][]string{},
			modelChannels: map[string][]*model.Channel{},
			channelGroups: map[string]map[int]string{},
		}, nil
	}

	channelIDSet := make(map[int]struct{}, len(abilities))
	for _, a := range abilities {
		channelIDSet[a.ChannelId] = struct{}{}
	}
	channelIDs := make([]int, 0, len(channelIDSet))
	for id := range channelIDSet {
		channelIDs = append(channelIDs, id)
	}
	var channels []model.Channel
	// Security invariant: never select key or base_url into workspace catalog structs.
	if err := db.WithContext(ctx).
		Select("id", "name", "type", "status", "tag", "models", "model_mapping", "setting", "settings").
		Where("id IN ? AND status = ?", channelIDs, common.ChannelStatusEnabled).
		Find(&channels).Error; err != nil {
		return nil, err
	}
	chByID := make(map[int]*model.Channel, len(channels))
	for i := range channels {
		chByID[channels[i].Id] = &channels[i]
	}

	modelGroupsMap := map[string]map[string]struct{}{}
	modelChannelsMap := map[string]map[int]*model.Channel{}
	channelGroups := map[string]map[int]string{}

	for _, a := range abilities {
		ch := chByID[a.ChannelId]
		if ch == nil {
			continue
		}
		matchedGroups := make([]string, 0, 1)
		if a.Group == "all" {
			matchedGroups = usableGroups
		} else if slices.Contains(usableGroups, a.Group) {
			matchedGroups = []string{a.Group}
		}
		if len(matchedGroups) == 0 {
			continue
		}
		if modelGroupsMap[a.Model] == nil {
			modelGroupsMap[a.Model] = map[string]struct{}{}
		}
		if modelChannelsMap[a.Model] == nil {
			modelChannelsMap[a.Model] = map[int]*model.Channel{}
		}
		if channelGroups[a.Model] == nil {
			channelGroups[a.Model] = map[int]string{}
		}
		for _, g := range matchedGroups {
			modelGroupsMap[a.Model][g] = struct{}{}
			if existing, exists := channelGroups[a.Model][ch.Id]; !exists || g < existing {
				channelGroups[a.Model][ch.Id] = g
			}
		}
		modelChannelsMap[a.Model][ch.Id] = ch
	}

	modelGroups := make(map[string][]string, len(modelGroupsMap))
	for name, gset := range modelGroupsMap {
		list := make([]string, 0, len(gset))
		for g := range gset {
			list = append(list, g)
		}
		sort.Strings(list)
		modelGroups[name] = list
	}
	modelChannels := make(map[string][]*model.Channel, len(modelChannelsMap))
	for name, cmap := range modelChannelsMap {
		list := make([]*model.Channel, 0, len(cmap))
		for _, ch := range cmap {
			list = append(list, ch)
		}
		sort.Slice(list, func(i, j int) bool { return list[i].Id < list[j].Id })
		modelChannels[name] = list
	}

	return &permittedModelAccess{
		user:          user,
		usableGroups:  usableGroups,
		modelGroups:   modelGroups,
		modelChannels: modelChannels,
		channelGroups: channelGroups,
	}, nil
}

func loadAllCatalogCandidates(ctx context.Context, userID int, modelFilter string) ([]service.CatalogCandidate, error) {
	all := make([]service.CatalogCandidate, 0)
	for page := 1; page <= 20; page++ {
		res, err := service.RoutingCatalog(ctx, service.CatalogRequest{
			UserID:   userID,
			Model:    modelFilter,
			Category: "all",
			Page:     page,
			PageSize: 100,
		})
		if err != nil {
			return nil, err
		}
		all = append(all, res.Items...)
		if len(res.Items) == 0 || len(all) >= res.Total {
			break
		}
	}
	return all, nil
}

// ListPermittedWorkspaceModels strictly returns ONLY models that currently have
// configured enabled channels AND are permitted for the authenticated user.
func ListPermittedWorkspaceModels(ctx context.Context, db *gorm.DB, userID int) ([]WorkspaceModelItem, []VendorCountItem, error) {
	access, err := loadPermittedModelAccess(ctx, db, userID, "")
	if err != nil {
		return nil, nil, err
	}
	if len(access.modelChannels) == 0 {
		return []WorkspaceModelItem{}, []VendorCountItem{}, nil
	}

	modelNames := make([]string, 0, len(access.modelChannels))
	for name := range access.modelChannels {
		modelNames = append(modelNames, name)
	}
	sort.Strings(modelNames)

	gatewayMeta, _ := model.ResolveCatalogMetadata(db.WithContext(ctx), modelNames)

	var vendors []model.Vendor
	_ = db.WithContext(ctx).Where("status = ?", 1).Find(&vendors).Error
	vendorByID := make(map[int]model.Vendor, len(vendors))
	for _, v := range vendors {
		vendorByID[v.Id] = v
	}
	// ResolveCatalogMetadata omits VendorID/Description; load exact/rule Model rows for richer descriptions/vendors.
	var fullModelRows []model.Model
	_ = db.WithContext(ctx).Order("id").Find(&fullModelRows).Error
	fullMetaByName := make(map[string]*model.Model, len(modelNames))
	for i := range fullModelRows {
		if fullModelRows[i].NameRule == model.NameRuleExact {
			fullMetaByName[fullModelRows[i].ModelName] = &fullModelRows[i]
		}
	}
	for _, rule := range []int{model.NameRulePrefix, model.NameRuleSuffix, model.NameRuleContains} {
		for i := range fullModelRows {
			m := &fullModelRows[i]
			if m.NameRule != rule {
				continue
			}
			for _, name := range modelNames {
				if _, exists := fullMetaByName[name]; !exists && m.MatchesName(name) {
					fullMetaByName[name] = m
				}
			}
		}
	}

	var customMetas []ModelWorkspaceMeta
	_ = db.WithContext(ctx).Where("model_name IN ?", modelNames).Find(&customMetas).Error
	customByName := make(map[string]ModelWorkspaceMeta, len(customMetas))
	for _, cm := range customMetas {
		customByName[cm.ModelName] = cm
	}

	candidates, _ := loadAllCatalogCandidates(ctx, userID, "")
	candsByModel := make(map[string][]service.CatalogCandidate)
	for _, c := range candidates {
		candsByModel[c.Model] = append(candsByModel[c.Model], c)
	}

	items := make([]WorkspaceModelItem, 0, len(modelNames))
	vendorCountsMap := make(map[string]int)

	for _, name := range modelNames {
		if gm := gatewayMeta[name]; gm != nil && gm.Status != 1 {
			continue
		}
		cm, hasCustom := customByName[name]
		if hasCustom && !cm.Enabled {
			continue
		}

		chs := access.modelChannels[name]
		if len(chs) == 0 {
			continue
		}
		channelTypes := make([]int, 0, len(chs))
		endpoints := make([]constant.EndpointType, 0)
		for _, ch := range chs {
			channelTypes = append(channelTypes, ch.Type)
			endpoints = append(endpoints, common.GetEndpointTypesByChannelType(ch.Type, name)...)
		}

		fm := fullMetaByName[name]
		tags := ""
		iconURL := ""
		description := ""
		vendorName := ""
		if fm != nil {
			tags = fm.Tags
			iconURL = fm.Icon
			description = strings.TrimSpace(fm.Description)
			if v, ok := vendorByID[fm.VendorID]; ok && strings.TrimSpace(v.Name) != "" {
				vendorName = strings.TrimSpace(v.Name)
				if iconURL == "" {
					iconURL = v.Icon
				}
			}
		}

		mcands := candsByModel[name]
		catalogCat := ""
		var quote service.CatalogQuote
		var totalSamples24h int64
		var weightedSuccess float64
		var totalRespSamples1h int64
		var weightedLatency float64
		if len(mcands) > 0 {
			catalogCat = mcands[0].Category
			quote = mcands[0].Quote
			for _, c := range mcands {
				if quote.Comparison != "available" && c.Quote.Comparison == "available" {
					quote = c.Quote
				}
				if iconURL == "" && c.Icon != "" {
					iconURL = c.Icon
				}
				if c.Metrics.Samples24h > 0 && c.Metrics.Success24h != nil {
					totalSamples24h += c.Metrics.Samples24h
					weightedSuccess += (*c.Metrics.Success24h) * float64(c.Metrics.Samples24h)
				}
				if c.Metrics.ResponseSamples1h > 0 && c.Metrics.ResponseMS1h != nil {
					totalRespSamples1h += c.Metrics.ResponseSamples1h
					weightedLatency += (*c.Metrics.ResponseMS1h) * float64(c.Metrics.ResponseSamples1h)
				}
			}
		} else {
			quote = service.CatalogQuote{Comparison: "unavailable", Currency: "USD", Prices: []service.CatalogPrice{}}
		}

		// When routing catalog candidates carry 0 samples (e.g. plugin/diagnostic-only observations),
		// fold weighted observations across the model's permitted active channels while preserving nil on 0 samples.
		if totalSamples24h == 0 || totalRespSamples1h == 0 {
			nowObs := time.Now()
			var chSamples24h int64
			var chWeightedSuccessPct float64
			var chSamples1h int64
			var chWeightedLatencyMS float64
			for _, ch := range chs {
				grp := access.channelGroups[name][ch.Id]
				obs := computeChannelObservations(db.WithContext(ctx), name, grp, ch, nowObs)
				if obs.samples24h > 0 && obs.successPct != nil {
					chSamples24h += obs.samples24h
					chWeightedSuccessPct += (*obs.successPct / 100.0) * float64(obs.samples24h)
				}
				if obs.samples1h > 0 && obs.latencyMS != nil {
					chSamples1h += obs.samples1h
					chWeightedLatencyMS += (*obs.latencyMS) * float64(obs.samples1h)
				}
			}
			if totalSamples24h == 0 && chSamples24h > 0 {
				totalSamples24h = chSamples24h
				weightedSuccess = chWeightedSuccessPct
			}
			if totalRespSamples1h == 0 && chSamples1h > 0 {
				totalRespSamples1h = chSamples1h
				weightedLatency = chWeightedLatencyMS
			}
		}

		var successPct *float64
		if totalSamples24h > 0 {
			avgRatio := weightedSuccess / float64(totalSamples24h)
			successPct = roundPercent(&avgRatio)
		}
		var latencyMS *float64
		if totalRespSamples1h > 0 {
			avgMS := weightedLatency / float64(totalRespSamples1h)
			latencyMS = roundMS(&avgMS)
		}

		category := inferWorkspaceCategory(name, tags, endpoints, catalogCat)
		if hasCustom && slices.Contains(AllowedCategories, cm.Category) {
			category = cm.Category
		}
		if vendorName == "" {
			vendorName = inferVendor(name, channelTypes)
		}
		if hasCustom && strings.TrimSpace(cm.Vendor) != "" {
			vendorName = strings.TrimSpace(cm.Vendor)
		}
		displayName := name
		if hasCustom && strings.TrimSpace(cm.DisplayName) != "" {
			displayName = strings.TrimSpace(cm.DisplayName)
		}
		if hasCustom && strings.TrimSpace(cm.IconURL) != "" {
			iconURL = strings.TrimSpace(cm.IconURL)
		}
		summary := description
		if hasCustom && strings.TrimSpace(cm.Summary) != "" {
			summary = strings.TrimSpace(cm.Summary)
		}
		if summary == "" {
			summary = defaultModelSummary(displayName, vendorName, category)
		}
		guide := ""
		if hasCustom {
			guide = cm.GuideMarkdown
		}
		var paramSchema common.RawMessage
		if hasCustom && strings.TrimSpace(cm.ParamSchemaJSON) != "" {
			var probe any
			if common.UnmarshalJsonStr(cm.ParamSchemaJSON, &probe) == nil {
				paramSchema = common.RawMessage(cm.ParamSchemaJSON)
			}
		}

		selectableCount := len(chs)
		item := WorkspaceModelItem{
			ModelName:              name,
			DisplayName:            displayName,
			Category:               category,
			Vendor:                 vendorName,
			IconURL:                iconURL,
			Summary:                summary,
			GuideMarkdown:          guide,
			IsNew:                  hasCustom && cm.IsNew,
			SortOrder:              cm.SortOrder,
			ParamSchema:            paramSchema,
			SuccessRate:            successPct,
			Samples24h:             totalSamples24h,
			LatencyMS:              latencyMS,
			ResponseSamples1h:      totalRespSamples1h,
			SelectableChannelCount: selectableCount,
			Quote:                  quote,
			AttachmentLimits:       defaultAttachmentLimits(category, name),
		}
		items = append(items, item)
		vendorCountsMap[vendorName]++
	}

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].SortOrder != items[j].SortOrder {
			return items[i].SortOrder < items[j].SortOrder
		}
		return items[i].ModelName < items[j].ModelName
	})

	vendorsOut := make([]VendorCountItem, 0, len(vendorCountsMap))
	for v, c := range vendorCountsMap {
		vendorsOut = append(vendorsOut, VendorCountItem{Vendor: v, Count: c})
	}
	sort.Slice(vendorsOut, func(i, j int) bool {
		if vendorsOut[i].Count != vendorsOut[j].Count {
			return vendorsOut[i].Count > vendorsOut[j].Count
		}
		return vendorsOut[i].Vendor < vendorsOut[j].Vendor
	})

	return items, vendorsOut, nil
}

func safeChannelDisplayName(ch *model.Channel, group string) string {
	if ch == nil {
		return group
	}
	name := strings.TrimSpace(ch.Name)
	if name != "" {
		return name
	}
	if tag := strings.TrimSpace(ch.GetTag()); tag != "" {
		return fmt.Sprintf("%s (#%d)", tag, ch.Id)
	}
	if group != "" {
		return fmt.Sprintf("%s · #%d", group, ch.Id)
	}
	return fmt.Sprintf("Channel #%d", ch.Id)
}

type channelObservationSummary struct {
	successPct       *float64
	samples24h       int64
	latencyMS        *float64
	samples1h        int64
	health           string
	responseKind     string
	diagnosticStatus string
	diagnosticAt     *int64
}

func resolveBillingModelName(modelName string, ch *model.Channel) string {
	billingModel := modelName
	if ch == nil || ch.ModelMapping == nil || *ch.ModelMapping == "" {
		return billingModel
	}
	var mapping map[string]string
	if common.UnmarshalJsonStr(*ch.ModelMapping, &mapping) != nil {
		return billingModel
	}
	seen := map[string]bool{}
	for mapping[billingModel] != "" && mapping[billingModel] != billingModel {
		if seen[billingModel] {
			break
		}
		seen[billingModel] = true
		billingModel = mapping[billingModel]
	}
	return billingModel
}

func resolveChannelProviderKeys(modelName string, ch *model.Channel) []string {
	if ch == nil {
		return nil
	}
	seen := map[string]bool{}
	keys := make([]string, 0, 4)
	addKey := func(k string) {
		if k != "" && !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}

	billingModel := resolveBillingModelName(modelName, ch)
	setting := ch.GetSetting()

	if g := jsplugin.DefaultRegistry.Generation(); g != nil {
		genStr := strconv.FormatUint(g.Number, 10)
		for _, plugin := range g.Plugins() {
			if plugin == nil {
				continue
			}
			_, _, serves := model.ResolveTaskPluginModel(g, billingModel, plugin.Meta.Models)
			if !serves {
				_, _, serves = model.ResolveTaskPluginModel(g, modelName, plugin.Meta.Models)
			}
			bound := slices.Contains(plugin.Meta.ChannelTypes, ch.Type) ||
				((ch.Type == constant.ChannelTypeTaskPlugin || ch.Type == constant.ChannelTypeNewAPI) && setting.BindsTaskPlugin(plugin.Meta.Key))
			if serves && bound {
				addKey("plugin:" + plugin.Meta.Key + ":" + genStr)
				addKey("plugin:" + plugin.Meta.Key + ":v1")
			}
		}
	}

	// Support explicit task plugin bindings on ChannelSetting (including custom/test plugins).
	boundPluginKeys := make([]string, 0, 1+len(setting.TaskExtendPluginKeys))
	if pk := strings.TrimSpace(setting.TaskPluginKey); pk != "" {
		boundPluginKeys = append(boundPluginKeys, pk)
	}
	for _, pk := range setting.TaskExtendPluginKeys {
		if trimmed := strings.TrimSpace(pk); trimmed != "" {
			boundPluginKeys = append(boundPluginKeys, trimmed)
		}
	}
	for _, pk := range boundPluginKeys {
		if g := jsplugin.DefaultRegistry.Generation(); g != nil {
			addKey("plugin:" + pk + ":" + strconv.FormatUint(g.Number, 10))
		}
		addKey("plugin:" + pk + ":1")
		addKey("plugin:" + pk + ":v1")
	}

	if ch.Type != constant.ChannelTypeTaskPlugin {
		addKey("builtin:" + strconv.Itoa(ch.Type) + ":v1")
	}
	return keys
}

func queryDiagnosticChannelFallback(db *gorm.DB, modelName string, channelID int, now time.Time) (diagSuccessPct *float64, diagSamples24h int64, diagLatencyMS *float64, diagSamples1h int64, diagStatus string, diagAt *int64) {
	if db == nil || channelID <= 0 || strings.TrimSpace(modelName) == "" {
		return
	}
	type stepRow struct {
		StepState   string
		Complete    bool
		ErrorCode   string
		DurationMS  int64
		UpdatedAt   int64
		RunState    string
		CompletedAt int64
	}
	var rows []stepRow
	err := db.Table("mowan_diagnostic_steps AS s").
		Select("s.state AS step_state, s.complete, s.error_code, s.duration_ms, s.updated_at, r.state AS run_state, r.completed_at").
		Joins("JOIN mowan_diagnostic_runs AS r ON r.id = s.run_id").
		Where("r.model_name = ? AND s.channel_id = ? AND s.state IN ?", modelName, channelID, []string{"completed", "failed"}).
		Order("s.updated_at desc").
		Limit(200).
		Scan(&rows).Error
	if err != nil || len(rows) == 0 {
		return
	}

	cutoff24h := now.Add(-24 * time.Hour).Unix()
	cutoff1h := now.Add(-time.Hour).Unix()
	var ok24h int64
	var totalMS1h float64

	latest := rows[0]
	latestTS := latest.UpdatedAt
	if latest.CompletedAt > latestTS {
		latestTS = latest.CompletedAt
	}
	if latestTS > 0 {
		tsCopy := latestTS
		diagAt = &tsCopy
	}
	if latest.Complete && strings.TrimSpace(latest.ErrorCode) == "" {
		diagStatus = "passed"
	} else if latest.RunState == "partial" {
		diagStatus = "partial"
	} else {
		diagStatus = "failed"
	}

	for _, r := range rows {
		ts := r.UpdatedAt
		if ts <= 0 {
			ts = r.CompletedAt
		}
		succeeded := r.Complete && strings.TrimSpace(r.ErrorCode) == ""
		if ts >= cutoff24h {
			diagSamples24h++
			if succeeded {
				ok24h++
			}
		}
		if ts >= cutoff1h && succeeded && r.DurationMS > 0 {
			diagSamples1h++
			totalMS1h += float64(r.DurationMS)
		}
	}
	if diagSamples24h > 0 {
		ratio := float64(ok24h) / float64(diagSamples24h)
		diagSuccessPct = roundPercent(&ratio)
	}
	if diagSamples1h > 0 {
		mean := totalMS1h / float64(diagSamples1h)
		diagLatencyMS = roundMS(&mean)
	}
	return
}

func computeChannelObservations(db *gorm.DB, modelName, group string, ch *model.Channel, now time.Time) channelObservationSummary {
	out := channelObservationSummary{
		health:       "unknown",
		responseKind: "ttft",
	}
	if db == nil || ch == nil {
		return out
	}

	providerKeys := resolveChannelProviderKeys(modelName, ch)
	defaultOps := []string{
		"chat",
		"responses",
		"responses.compact",
		"image.generate",
		"image.edit",
		"video.create",
		"audio.speech",
		"audio.transcription",
		"audio.translation",
		"embeddings",
		"rerank",
		"moderations",
		"realtime",
		"mj.imagine",
		"mj.video",
	}

	seenKeys := map[model.RoutingMetricKey]bool{}
	metricKeys := make([]model.RoutingMetricKey, 0, len(providerKeys)*len(defaultOps))
	addMetricKey := func(k model.RoutingMetricKey) {
		if k.ClientModel == "" || k.BusinessGroup == "" || k.ProtocolClass == "" || k.ProviderKey == "" || k.OperationKey == "" {
			return
		}
		if !seenKeys[k] {
			seenKeys[k] = true
			metricKeys = append(metricKeys, k)
		}
	}

	for _, pk := range providerKeys {
		protos := []string{"stream", "sync", "async"}
		if strings.HasPrefix(pk, "plugin:") {
			protos = []string{"async", "sync", "stream"}
		}
		for _, proto := range protos {
			for _, op := range defaultOps {
				addMetricKey(model.RoutingMetricKey{
					ClientModel:   modelName,
					BusinessGroup: group,
					ProtocolClass: proto,
					ProviderKey:   pk,
					OperationKey:  op,
				})
			}
		}
	}

	// Also discover any persisted bucket dimensions (e.g. plugin native:<action> or custom plugin keys) for this channel.
	type bucketDim struct {
		ProtocolClass string
		ProviderKey   string
		OperationKey  string
	}
	var discovered []bucketDim
	_ = db.Model(&model.RoutingMetricBucket{}).
		Distinct("protocol_class", "provider_key", "operation_key").
		Where("client_model = ? AND business_group = ? AND channel_id = ?", modelName, group, ch.Id).
		Find(&discovered).Error
	for _, d := range discovered {
		allowedProvider := slices.Contains(providerKeys, d.ProviderKey) ||
			(ch.Type == constant.ChannelTypeTaskPlugin && strings.HasPrefix(d.ProviderKey, "plugin:"))
		if allowedProvider {
			addMetricKey(model.RoutingMetricKey{
				ClientModel:   modelName,
				BusinessGroup: group,
				ProtocolClass: d.ProtocolClass,
				ProviderKey:   d.ProviderKey,
				OperationKey:  d.OperationKey,
			})
		}
	}

	store := model.RoutingMetricsStore{DB: db}
	var totalEligible24h int64
	var totalSuccess24h int64
	var totalSpeedSamples1h int64
	var totalSpeedMS1h float64
	var dominantSpeedSamples int64

	for _, key := range metricKeys {
		stage := model.RoutingStageAttempt
		if key.ProtocolClass == "async" {
			stage = model.RoutingStageTaskTerminal
		}
		day, errDay := store.Fold(key, stage, []int{ch.Id}, now.Add(-24*time.Hour), now)
		hour, errHour := store.Fold(key, stage, []int{ch.Id}, now.Add(-time.Hour), now)
		if errDay == nil && day.Eligible > 0 {
			totalEligible24h += day.Eligible
			totalSuccess24h += day.Success
		}
		if errHour == nil && hour.SpeedSamples > 0 {
			totalSpeedSamples1h += hour.SpeedSamples
			totalSpeedMS1h += hour.SpeedTotalMS
			if hour.SpeedSamples >= dominantSpeedSamples {
				dominantSpeedSamples = hour.SpeedSamples
				if key.ProtocolClass == "async" {
					out.responseKind = "task_terminal"
				} else if key.ProtocolClass == "sync" {
					out.responseKind = "response"
				} else {
					out.responseKind = "ttft"
				}
			}
		}
		if h, hErr := store.ReadHealth(key, stage, day.Active, now); hErr == nil && h.Health.LastEventAt > 0 {
			if h.Health.State != model.RoutingHealthClosed {
				out.health = "soft_offline"
			} else if h.Congested && out.health != "soft_offline" {
				out.health = "congested"
			} else if out.health == "unknown" {
				out.health = "normal"
			}
		}
	}

	if totalEligible24h > 0 {
		out.samples24h = totalEligible24h
		ratio := float64(totalSuccess24h) / float64(totalEligible24h)
		out.successPct = roundPercent(&ratio)
	}
	if totalSpeedSamples1h > 0 {
		out.samples1h = totalSpeedSamples1h
		mean := totalSpeedMS1h / float64(totalSpeedSamples1h)
		out.latencyMS = roundMS(&mean)
	}

	// Consult modeldiagnostics per-channel probe history as supplemental metadata & fallback when routing buckets have 0 samples.
	diagSR, diagS24, diagLat, diagS1h, diagStatus, diagAt := queryDiagnosticChannelFallback(db, modelName, ch.Id, now)
	out.diagnosticStatus = diagStatus
	out.diagnosticAt = diagAt
	if out.samples24h == 0 && diagS24 > 0 && diagSR != nil {
		out.successPct = diagSR
		out.samples24h = diagS24
	}
	if out.samples1h == 0 && diagS1h > 0 && diagLat != nil {
		out.latencyMS = diagLat
		out.samples1h = diagS1h
		out.responseKind = "response"
	}
	if out.health == "unknown" && diagStatus != "" {
		if diagStatus == "passed" {
			out.health = "normal"
		} else if diagStatus == "partial" {
			out.health = "congested"
		}
	}
	return out
}

func channelPriceCost(q service.CatalogQuote) float64 {
	if q.EstimatedTotal != nil && !math.IsNaN(*q.EstimatedTotal) && *q.EstimatedTotal >= 0 {
		return *q.EstimatedTotal
	}
	for _, p := range q.Prices {
		if p.Amount != nil && !math.IsNaN(*p.Amount) && *p.Amount >= 0 {
			return *p.Amount
		}
		if p.Min != nil && !math.IsNaN(*p.Min) && *p.Min >= 0 {
			return *p.Min
		}
	}
	if q.Expression != nil && q.Expression.GroupRatio > 0 {
		return q.Expression.GroupRatio
	}
	return math.MaxFloat64
}

func sortParticipatingChannels(channels []WorkspaceChannelItem, strategy string, manualID *int) []WorkspaceChannelItem {
	sorted := append([]WorkspaceChannelItem(nil), channels...)
	sort.SliceStable(sorted, func(i, j int) bool {
		a, b := sorted[i], sorted[j]
		if a.Participating != b.Participating {
			return a.Participating
		}
		if strategy == "manual" && manualID != nil {
			if (a.ID == *manualID) != (b.ID == *manualID) {
				return a.ID == *manualID
			}
		}
		switch strategy {
		case "price":
			ca, cb := channelPriceCost(a.Quote), channelPriceCost(b.Quote)
			if ca != cb {
				return ca < cb
			}
		case "speed":
			if (a.LatencyMS != nil) != (b.LatencyMS != nil) {
				return a.LatencyMS != nil
			}
			if a.LatencyMS != nil && b.LatencyMS != nil && *a.LatencyMS != *b.LatencyMS {
				return *a.LatencyMS < *b.LatencyMS
			}
			ca, cb := channelPriceCost(a.Quote), channelPriceCost(b.Quote)
			if ca != cb {
				return ca < cb
			}
		case "success":
			if (a.SuccessRate != nil) != (b.SuccessRate != nil) {
				return a.SuccessRate != nil
			}
			if a.SuccessRate != nil && b.SuccessRate != nil && *a.SuccessRate != *b.SuccessRate {
				return *a.SuccessRate > *b.SuccessRate
			}
			ca, cb := channelPriceCost(a.Quote), channelPriceCost(b.Quote)
			if ca != cb {
				return ca < cb
			}
		default: // balanced
			score := func(item WorkspaceChannelItem) float64 {
				sr := 85.0
				if item.SuccessRate != nil {
					sr = *item.SuccessRate
				}
				latPenalty := 5.0
				if item.LatencyMS != nil {
					latPenalty = math.Min(30.0, (*item.LatencyMS)/1000.0)
				}
				cost := channelPriceCost(item.Quote)
				costPenalty := 5.0
				if cost < math.MaxFloat64 {
					costPenalty = math.Min(30.0, cost)
				}
				return sr - latPenalty - costPenalty
			}
			sa, sb := score(a), score(b)
			if math.Abs(sa-sb) > 1e-6 {
				return sa > sb
			}
		}
		return a.ID < b.ID
	})
	rank := 1
	for idx := range sorted {
		if sorted[idx].Participating {
			sorted[idx].PriorityRank = rank
			rank++
		} else {
			sorted[idx].PriorityRank = 0
		}
	}
	return sorted
}

func GetModelRoutingView(ctx context.Context, db *gorm.DB, userID int, modelName string) (*ModelRoutingView, error) {
	modelName = strings.TrimSpace(modelName)
	if modelName == "" {
		return nil, common.NewMessage("Model name is required")
	}
	access, err := loadPermittedModelAccess(ctx, db, userID, modelName)
	if err != nil {
		return nil, err
	}
	chs := access.modelChannels[modelName]
	if len(chs) == 0 {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}
	prefs, err := GetOrDefaultUserPrefs(db.WithContext(ctx), userID)
	if err != nil {
		return nil, err
	}

	cands, _ := loadAllCatalogCandidates(ctx, userID, modelName)
	candByGroup := make(map[string]service.CatalogCandidate, len(cands))
	for _, c := range cands {
		candByGroup[c.Group] = c
	}

	excludedSet := make(map[int]struct{})
	for _, id := range prefs.ChannelExclusions[modelName] {
		excludedSet[id] = struct{}{}
	}
	// Safety fallback if historical prefs excluded every currently active channel.
	participatingCount := 0
	for _, ch := range chs {
		if _, ex := excludedSet[ch.Id]; !ex {
			participatingCount++
		}
	}
	if participatingCount == 0 {
		excludedSet = map[int]struct{}{}
	}

	now := time.Now()
	items := make([]WorkspaceChannelItem, 0, len(chs))
	excludedOut := make([]int, 0)
	participatingOut := make([]int, 0, len(chs))

	for _, ch := range chs {
		group := access.channelGroups[modelName][ch.Id]
		cand, hasCand := candByGroup[group]
		quote := service.CatalogQuote{Comparison: "unavailable", Currency: "USD", Prices: []service.CatalogPrice{}}
		if hasCand {
			quote = cand.Quote
			if len(cand.Variants) > 1 {
				chProvKeys := resolveChannelProviderKeys(modelName, ch)
				for _, v := range cand.Variants {
					if slices.Contains(chProvKeys, v.ProviderKey) && (v.Quote.Comparison == "available" || len(v.Quote.Prices) > 0 || v.Quote.Expression != nil) {
						quote = v.Quote
						break
					}
				}
			}
		}
		obs := computeChannelObservations(db.WithContext(ctx), modelName, group, ch, now)
		sr, s24, lat, s1h, health, respKind := obs.successPct, obs.samples24h, obs.latencyMS, obs.samples1h, obs.health, obs.responseKind
		if sr == nil && hasCand && cand.Metrics.Samples24h > 0 && cand.Metrics.Success24h != nil {
			sr = roundPercent(cand.Metrics.Success24h)
			s24 = cand.Metrics.Samples24h
		}
		if lat == nil && hasCand && cand.Metrics.ResponseSamples1h > 0 && cand.Metrics.ResponseMS1h != nil {
			lat = roundMS(cand.Metrics.ResponseMS1h)
			s1h = cand.Metrics.ResponseSamples1h
		}
		if health == "unknown" && hasCand && cand.Health != "" {
			health = cand.Health
		}
		if hasCand && cand.Metrics.ResponseKind != "" && obs.samples1h == 0 {
			respKind = cand.Metrics.ResponseKind
		}
		_, isExcluded := excludedSet[ch.Id]
		participating := !isExcluded
		if isExcluded {
			excludedOut = append(excludedOut, ch.Id)
		} else {
			participatingOut = append(participatingOut, ch.Id)
		}
		vendor := inferVendor(modelName, []int{ch.Type})
		if tag := strings.TrimSpace(ch.GetTag()); tag != "" {
			vendor = tag
		}
		items = append(items, WorkspaceChannelItem{
			ID:                ch.Id,
			Name:              safeChannelDisplayName(ch, group),
			Group:             group,
			Vendor:            vendor,
			Health:            health,
			Participating:     participating,
			SuccessRate:       sr,
			Samples24h:        s24,
			LatencyMS:         lat,
			ResponseSamples1h: s1h,
			ResponseKind:      respKind,
			DiagnosticStatus:  obs.diagnosticStatus,
			DiagnosticAt:      obs.diagnosticAt,
			Quote:             quote,
		})
	}

	autoStrategy := prefs.RoutingStrategy
	if !slices.Contains(AllowedStrategies, autoStrategy) {
		autoStrategy = "balanced"
	}
	effectiveStrategy := autoStrategy
	var manualPtr *int
	if lockedID, ok := prefs.ManualChannels[modelName]; ok && lockedID > 0 && slices.Contains(participatingOut, lockedID) {
		idCopy := lockedID
		manualPtr = &idCopy
		effectiveStrategy = "manual"
	}

	sorted := sortParticipatingChannels(items, effectiveStrategy, manualPtr)
	var first *WorkspaceChannelItem
	for i := range sorted {
		if sorted[i].Participating {
			copyFirst := sorted[i]
			first = &copyFirst
			break
		}
	}

	// Cross-check against smartrouting.Rank when groups differ so strategy order matches gateway smart routing.
	if effectiveStrategy != "manual" && len(cands) > 1 {
		rankReq := smartrouting.RankRequest{
			Strategy:    autoStrategy,
			ClientModel: modelName,
			RequestID:   common.GetUUID(),
			Now:         now,
		}
		participatingGroups := make(map[string]bool)
		for _, chItem := range sorted {
			if chItem.Participating {
				participatingGroups[chItem.Group] = true
			}
		}
		for _, c := range cands {
			if !participatingGroups[c.Group] {
				continue
			}
			rankReq.Candidates = append(rankReq.Candidates, smartrouting.RankCandidate{
				Group:      c.Group,
				Comparable: c.Quote.Comparison == "available",
				Cost:       channelPriceCost(c.Quote),
			})
		}
		if ranked, rankErr := smartrouting.Rank(rankReq); rankErr == nil && len(ranked.Candidates) > 0 {
			topGroup := ranked.Candidates[0].Group
			for i := range sorted {
				if sorted[i].Participating && sorted[i].Group == topGroup {
					copyTop := sorted[i]
					first = &copyTop
					break
				}
			}
		}
	}

	return &ModelRoutingView{
		Model:                  modelName,
		Strategy:               effectiveStrategy,
		AutoStrategy:           autoStrategy,
		ManualChannelID:        manualPtr,
		ExcludedChannelIDs:     excludedOut,
		ParticipatingIDs:       participatingOut,
		SelectableChannelCount: len(chs),
		EffectiveFirstChannel:  first,
		Channels:               sorted,
	}, nil
}

func SaveModelRoutingPreferences(ctx context.Context, db *gorm.DB, userID int, input SaveRoutingInput) (*ModelRoutingView, error) {
	modelName := strings.TrimSpace(input.Model)
	if modelName == "" {
		return nil, common.NewMessage("Model name is required")
	}
	access, err := loadPermittedModelAccess(ctx, db, userID, modelName)
	if err != nil {
		return nil, err
	}
	chs := access.modelChannels[modelName]
	if len(chs) == 0 {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}
	activeIDs := make([]int, 0, len(chs))
	for _, ch := range chs {
		activeIDs = append(activeIDs, ch.Id)
	}

	strategy := strings.TrimSpace(input.Strategy)
	if strategy == "auto" || strategy == "" {
		strategy = "balanced"
	}
	if strategy != "manual" && !slices.Contains(AllowedStrategies, strategy) {
		return nil, common.NewMessage("Invalid routing strategy")
	}

	excludedSet := make(map[int]bool)
	if input.HasParticipatingList {
		partSet := make(map[int]bool, len(input.ParticipatingChannelIDs))
		for _, id := range input.ParticipatingChannelIDs {
			partSet[id] = true
		}
		for _, id := range activeIDs {
			if !partSet[id] {
				excludedSet[id] = true
			}
		}
	} else {
		for _, id := range input.ExcludedChannelIDs {
			if slices.Contains(activeIDs, id) {
				excludedSet[id] = true
			}
		}
	}

	remaining := make([]int, 0, len(activeIDs))
	excludedList := make([]int, 0)
	for _, id := range activeIDs {
		if excludedSet[id] {
			excludedList = append(excludedList, id)
		} else {
			remaining = append(remaining, id)
		}
	}

	// CRITICAL A3 INVARIANT: At least 1 active channel MUST remain participating!
	if len(remaining) < 1 {
		return nil, common.NewMessage("At least 1 participating channel must remain selected")
	}

	if strategy == "manual" {
		if input.ManualChannelID == nil || *input.ManualChannelID <= 0 {
			return nil, common.NewMessage("Manual routing requires selecting a channel")
		}
		if !slices.Contains(remaining, *input.ManualChannelID) {
			return nil, common.NewMessage("Selected manual channel must be an active participating channel")
		}
	} else if input.ManualChannelID != nil && *input.ManualChannelID > 0 {
		if !slices.Contains(remaining, *input.ManualChannelID) {
			return nil, common.NewMessage("Selected manual channel must be an active participating channel")
		}
		strategy = "manual"
	}

	err = db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		prefs, loadErr := GetOrDefaultUserPrefs(tx, userID)
		if loadErr != nil {
			return loadErr
		}
		if strategy != "manual" {
			prefs.RoutingStrategy = strategy
			delete(prefs.ManualChannels, modelName)
		} else if input.ManualChannelID != nil {
			prefs.ManualChannels[modelName] = *input.ManualChannelID
		}
		if len(excludedList) == 0 {
			delete(prefs.ChannelExclusions, modelName)
		} else {
			sort.Ints(excludedList)
			prefs.ChannelExclusions[modelName] = excludedList
		}
		return SaveUserPrefs(tx, &prefs)
	})
	if err != nil {
		return nil, err
	}
	return GetModelRoutingView(ctx, db, userID, modelName)
}

// ResolveUserModelRouting is an extension seam for Wave 2/3 chat & task execution
// to read the user's effective strategy, manual channel lock, and participating channels.
func ResolveUserModelRouting(ctx context.Context, db *gorm.DB, userID int, modelName string) (*ResolvedUserRouting, error) {
	view, err := GetModelRoutingView(ctx, db, userID, modelName)
	if err != nil {
		return nil, err
	}
	groups := make([]string, 0, len(view.Channels))
	seenGroups := make(map[string]bool)
	for _, ch := range view.Channels {
		if !ch.Participating {
			continue
		}
		if !seenGroups[ch.Group] {
			seenGroups[ch.Group] = true
			groups = append(groups, ch.Group)
		}
	}
	return &ResolvedUserRouting{
		Model:                  view.Model,
		Strategy:               view.Strategy,
		ManualChannelID:        view.ManualChannelID,
		ParticipatingChannels:  view.ParticipatingIDs,
		OrderedCandidateGroups: groups,
	}, nil
}
