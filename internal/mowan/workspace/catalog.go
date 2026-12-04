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
	"github.com/QuantumNous/new-api/relaykit/dto"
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

func isWorkspaceHiddenToolModel(modelName string, endpoints []constant.EndpointType) bool {
	switch strings.TrimSpace(modelName) {
	case constant.DeepSeekSearchModel, constant.DeepSeekFetchModel:
		return true
	}
	if len(endpoints) == 0 {
		return false
	}
	for _, ep := range endpoints {
		switch ep {
		case constant.EndpointTypeDeepSeekToolsSearch,
			constant.EndpointTypeDeepSeekToolsFetch,
			constant.EndpointTypeOpenAIAlphaSearch:
		default:
			return false
		}
	}
	return true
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

	disabledCfg, err := LoadDisabledModelsConfig(db.WithContext(ctx))
	if err != nil {
		return nil, err
	}
	if targetModel != "" {
		if _, blocked := MatchDisabledModelRule(disabledCfg.Patterns, targetModel); blocked {
			return &permittedModelAccess{
				user:          user,
				usableGroups:  usableGroups,
				modelGroups:   map[string][]string{},
				modelChannels: map[string][]*model.Channel{},
				channelGroups: map[string]map[int]string{},
			}, nil
		}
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
		if _, blocked := MatchDisabledModelRule(disabledCfg.Patterns, a.Model); blocked {
			continue
		}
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
		fm := fullMetaByName[name]
		channelTypes := make([]int, 0, len(chs))
		endpoints := make([]constant.EndpointType, 0)
		for _, ch := range chs {
			channelTypes = append(channelTypes, ch.Type)
			for _, ep := range resolveChannelEndpointTypes(ch, name) {
				if !slices.Contains(endpoints, ep) {
					endpoints = append(endpoints, ep)
				}
			}
		}
		if fm != nil {
			endpoints = appendDeclaredModelEndpoints(endpoints, fm.Endpoints)
		}
		if isWorkspaceHiddenToolModel(name, endpoints) {
			continue
		}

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

func resolveChannelEndpointTypes(ch *model.Channel, modelName string) []constant.EndpointType {
	if ch == nil {
		return nil
	}
	if ch.Type == constant.ChannelTypeAdvancedCustom {
		if preset := common.GetAdvancedCustomPreset(ch.Type); preset != nil {
			return preset.SupportedEndpointTypesForModel(modelName)
		}
		if strings.TrimSpace(ch.OtherSettings) != "" {
			var other dto.ChannelOtherSettings
			if common.UnmarshalJsonStr(ch.OtherSettings, &other) == nil && other.AdvancedCustom != nil {
				return other.AdvancedCustom.SupportedEndpointTypesForModel(modelName)
			}
		}
	}
	return common.GetEndpointTypesByChannelType(ch.Type, modelName)
}

func appendDeclaredModelEndpoints(endpoints []constant.EndpointType, endpointsJSON string) []constant.EndpointType {
	trimmed := strings.TrimSpace(endpointsJSON)
	if trimmed == "" {
		return endpoints
	}
	var raw map[string]any
	if err := common.Unmarshal([]byte(trimmed), &raw); err != nil {
		return endpoints
	}
	for k, v := range raw {
		if k == "" {
			continue
		}
		switch v.(type) {
		case string, map[string]any:
			ep := constant.EndpointType(k)
			if !slices.Contains(endpoints, ep) {
				endpoints = append(endpoints, ep)
			}
		}
	}
	return endpoints
}

// GetPermittedWorkspaceModel resolves permission, category, metadata, and attachment limits
// for a single target model without scanning the full catalog, pricing quotes, or channel metrics.
func GetPermittedWorkspaceModel(ctx context.Context, db *gorm.DB, userID int, modelName string) (*WorkspaceModelItem, error) {
	name := strings.TrimSpace(modelName)
	if name == "" {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}
	access, err := loadPermittedModelAccess(ctx, db, userID, name)
	if err != nil {
		return nil, err
	}
	chs := access.modelChannels[name]
	if len(chs) == 0 {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}

	// Match Model metadata identically to ListPermittedWorkspaceModels / ResolveCatalogMetadata:
	// exact match first (latest ID wins on duplicates), falling back to rule rows in
	// prefix -> suffix -> contains priority (earliest ID wins).
	var fm *model.Model
	var exactRow model.Model
	exactErr := db.WithContext(ctx).
		Where("name_rule = ? AND model_name = ?", model.NameRuleExact, name).
		Order("id desc").
		First(&exactRow).Error
	if exactErr == nil {
		fm = &exactRow
	} else if !errors.Is(exactErr, gorm.ErrRecordNotFound) {
		return nil, exactErr
	} else {
		var ruleRows []model.Model
		if ruleErr := db.WithContext(ctx).
			Where("name_rule IN ?", []int{model.NameRulePrefix, model.NameRuleSuffix, model.NameRuleContains}).
			Order("id").
			Find(&ruleRows).Error; ruleErr != nil {
			return nil, ruleErr
		}
		for _, rule := range []int{model.NameRulePrefix, model.NameRuleSuffix, model.NameRuleContains} {
			for i := range ruleRows {
				if ruleRows[i].NameRule == rule && ruleRows[i].MatchesName(name) {
					fm = &ruleRows[i]
					break
				}
			}
			if fm != nil {
				break
			}
		}
	}
	if fm != nil && fm.Status != 1 {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}

	var cm ModelWorkspaceMeta
	cmErr := db.WithContext(ctx).Where("model_name = ?", name).First(&cm).Error
	if cmErr != nil && !errors.Is(cmErr, gorm.ErrRecordNotFound) {
		return nil, cmErr
	}
	hasCustom := cmErr == nil
	if hasCustom && !cm.Enabled {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}

	channelTypes := make([]int, 0, len(chs))
	endpoints := make([]constant.EndpointType, 0)
	for _, ch := range chs {
		channelTypes = append(channelTypes, ch.Type)
		for _, ep := range resolveChannelEndpointTypes(ch, name) {
			if !slices.Contains(endpoints, ep) {
				endpoints = append(endpoints, ep)
			}
		}
	}
	if fm != nil {
		endpoints = appendDeclaredModelEndpoints(endpoints, fm.Endpoints)
	}
	if isWorkspaceHiddenToolModel(name, endpoints) {
		return nil, common.NewMessage("Model is unavailable or unauthorized")
	}

	tags := ""
	iconURL := ""
	description := ""
	vendorName := ""
	if fm != nil {
		tags = fm.Tags
		iconURL = fm.Icon
		description = strings.TrimSpace(fm.Description)
		if fm.VendorID > 0 {
			var v model.Vendor
			if db.WithContext(ctx).Where("id = ? AND status = ?", fm.VendorID, 1).First(&v).Error == nil && strings.TrimSpace(v.Name) != "" {
				vendorName = strings.TrimSpace(v.Name)
				if iconURL == "" {
					iconURL = v.Icon
				}
			}
		}
	}

	category := inferWorkspaceCategory(name, tags, endpoints, "")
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

	return &WorkspaceModelItem{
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
		SelectableChannelCount: len(chs),
		Quote:                  service.CatalogQuote{Comparison: "unavailable", Currency: "USD", Prices: []service.CatalogPrice{}},
		AttachmentLimits:       defaultAttachmentLimits(category, name),
	}, nil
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
	successPct        *float64
	samples24h        int64
	success24h        int64
	latencyMS         *float64
	samples1h         int64
	speedTotalMS1h    float64
	lastObservationAt int64
	active            int64
	sent60s           int64
	limited60s        int64
	dominantProto     string
	dominantProvider  string
	dominantOp        string
	health            string
	responseKind      string
	diagnosticStatus  string
	diagnosticAt      *int64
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

func resolveBoundPluginKeys(ch *model.Channel) []string {
	if ch == nil {
		return nil
	}
	setting := ch.GetSetting()
	seen := map[string]bool{}
	out := make([]string, 0, 1+len(setting.TaskExtendPluginKeys))
	if pk := strings.TrimSpace(setting.TaskPluginKey); pk != "" && !seen[pk] {
		seen[pk] = true
		out = append(out, pk)
	}
	for _, pk := range setting.TaskExtendPluginKeys {
		if trimmed := strings.TrimSpace(pk); trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			out = append(out, trimmed)
		}
	}
	return out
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
	for _, pk := range resolveBoundPluginKeys(ch) {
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

func channelAllowsProviderKey(ch *model.Channel, providerKeys []string, boundPluginKeys []string, candidate string) bool {
	if ch == nil || candidate == "" {
		return false
	}
	if slices.Contains(providerKeys, candidate) {
		return true
	}
	if ch.Type == constant.ChannelTypeTaskPlugin && strings.HasPrefix(candidate, "plugin:") {
		return true
	}
	for _, pk := range boundPluginKeys {
		if strings.HasPrefix(candidate, "plugin:"+pk+":") {
			return true
		}
	}
	return false
}

func routingKeyStageID(k model.RoutingMetricKey, stage model.RoutingMetricStage) string {
	return k.ProtocolClass + "\x00" + k.ProviderKey + "\x00" + k.OperationKey + "\x00" + string(stage)
}

type diagnosticFallbackSummary struct {
	successPct *float64
	samples24h int64
	success24h int64
	latencyMS  *float64
	samples1h  int64
	totalMS1h  float64
	status     string
	at         *int64
}

func queryDiagnosticChannelFallback(db *gorm.DB, modelName string, channelID int, now time.Time) diagnosticFallbackSummary {
	var out diagnosticFallbackSummary
	if db == nil || channelID <= 0 || strings.TrimSpace(modelName) == "" {
		return out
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
		return out
	}

	cutoff24h := now.Add(-24 * time.Hour).Unix()
	cutoff1h := now.Add(-time.Hour).Unix()

	latest := rows[0]
	latestTS := latest.UpdatedAt
	if latest.CompletedAt > latestTS {
		latestTS = latest.CompletedAt
	}
	if latestTS > 0 {
		tsCopy := latestTS
		out.at = &tsCopy
	}
	if latest.Complete && strings.TrimSpace(latest.ErrorCode) == "" {
		out.status = "passed"
	} else if latest.RunState == "partial" {
		out.status = "partial"
	} else {
		out.status = "failed"
	}

	for _, r := range rows {
		ts := r.UpdatedAt
		if ts <= 0 {
			ts = r.CompletedAt
		}
		succeeded := r.Complete && strings.TrimSpace(r.ErrorCode) == ""
		if ts >= cutoff24h {
			out.samples24h++
			if succeeded {
				out.success24h++
			}
		}
		if ts >= cutoff1h && succeeded && r.DurationMS > 0 {
			out.samples1h++
			out.totalMS1h += float64(r.DurationMS)
		}
	}
	if out.samples24h > 0 {
		ratio := float64(out.success24h) / float64(out.samples24h)
		out.successPct = roundPercent(&ratio)
	}
	if out.samples1h > 0 {
		mean := out.totalMS1h / float64(out.samples1h)
		out.latencyMS = roundMS(&mean)
	}
	return out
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
	boundPluginKeys := resolveBoundPluginKeys(ch)

	// Discover ONLY persisted (protocol_class, provider_key, operation_key) rows for this channel within the 24h window.
	cutoff24hMin := now.Add(-24*time.Hour).Unix() / 60 * 60
	nowMin := now.Unix() / 60 * 60
	type bucketDim struct {
		ProtocolClass string
		ProviderKey   string
		OperationKey  string
	}
	var discovered []bucketDim
	_ = db.Model(&model.RoutingMetricBucket{}).
		Distinct("protocol_class", "provider_key", "operation_key").
		Where("client_model = ? AND business_group = ? AND channel_id = ? AND minute >= ? AND minute <= ?", modelName, group, ch.Id, cutoff24hMin, nowMin).
		Find(&discovered).Error

	seenKeys := make(map[model.RoutingMetricKey]bool, len(discovered))
	metricKeys := make([]model.RoutingMetricKey, 0, len(discovered))
	for _, d := range discovered {
		if d.ProtocolClass == "" || d.ProviderKey == "" || d.OperationKey == "" {
			continue
		}
		if !channelAllowsProviderKey(ch, providerKeys, boundPluginKeys, d.ProviderKey) {
			continue
		}
		k := model.RoutingMetricKey{
			ClientModel:   modelName,
			BusinessGroup: group,
			ProtocolClass: d.ProtocolClass,
			ProviderKey:   d.ProviderKey,
			OperationKey:  d.OperationKey,
		}
		if !seenKeys[k] {
			seenKeys[k] = true
			metricKeys = append(metricKeys, k)
		}
	}

	store := model.RoutingMetricsStore{DB: db}
	var totalEligible24h int64
	var totalSuccess24h int64
	var totalSpeedSamples1h int64
	var totalSpeedMS1h float64
	var dominantSamples int64
	var dominantSpeedSamples int64
	activeByKeyStage := make(map[string]int64, len(metricKeys))

	for _, key := range metricKeys {
		stage := model.RoutingStageAttempt
		if key.ProtocolClass == "async" {
			stage = model.RoutingStageTaskTerminal
		}
		day, errDay := store.Fold(key, stage, []int{ch.Id}, now.Add(-24*time.Hour), now)
		hour, errHour := store.Fold(key, stage, []int{ch.Id}, now.Add(-time.Hour), now)
		if errDay == nil {
			activeByKeyStage[routingKeyStageID(key, stage)] = day.Active
			out.active += day.Active
			if day.LastObservationAt > out.lastObservationAt {
				out.lastObservationAt = day.LastObservationAt
			}
			if day.Eligible > 0 {
				totalEligible24h += day.Eligible
				totalSuccess24h += day.Success
				if day.Eligible >= dominantSamples {
					dominantSamples = day.Eligible
					out.dominantProto = key.ProtocolClass
					out.dominantProvider = key.ProviderKey
					out.dominantOp = key.OperationKey
				}
			}
		}
		if errHour == nil {
			if hour.LastObservationAt > out.lastObservationAt {
				out.lastObservationAt = hour.LastObservationAt
			}
			if hour.SpeedSamples > 0 {
				totalSpeedSamples1h += hour.SpeedSamples
				totalSpeedMS1h += hour.SpeedTotalMS
				if hour.SpeedSamples >= dominantSpeedSamples {
					dominantSpeedSamples = hour.SpeedSamples
					if out.dominantProto == "" {
						out.dominantProto = key.ProtocolClass
						out.dominantProvider = key.ProviderKey
						out.dominantOp = key.OperationKey
					}
					if key.ProtocolClass == "async" {
						out.responseKind = "task_terminal"
					} else if key.ProtocolClass == "sync" {
						out.responseKind = "response"
					} else {
						out.responseKind = "ttft"
					}
				}
			}
		}
	}

	// Query routing health directly by (client_model, business_group) instead of probing synthetic keys.
	var healthRows []model.RoutingHealth
	_ = db.Where("client_model = ? AND business_group = ? AND last_event_at > 0", modelName, group).
		Find(&healthRows).Error
	for _, hr := range healthRows {
		if !channelAllowsProviderKey(ch, providerKeys, boundPluginKeys, hr.ProviderKey) {
			continue
		}
		expectedStage := model.RoutingStageAttempt
		if hr.ProtocolClass == "async" {
			expectedStage = model.RoutingStageTaskTerminal
		}
		if hr.Stage != expectedStage && !(hr.ProtocolClass == "async" && hr.Stage == model.RoutingStageAttempt) {
			continue
		}
		active := activeByKeyStage[routingKeyStageID(hr.RoutingMetricKey, hr.Stage)]
		if h, hErr := store.ReadHealth(hr.RoutingMetricKey, hr.Stage, active, now); hErr == nil && h.Health.LastEventAt > 0 {
			if hr.Stage == expectedStage {
				out.sent60s += h.Sent60s
				out.limited60s += h.RateLimited60s
			}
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
		out.success24h = totalSuccess24h
		ratio := float64(totalSuccess24h) / float64(totalEligible24h)
		out.successPct = roundPercent(&ratio)
	}
	if totalSpeedSamples1h > 0 {
		out.samples1h = totalSpeedSamples1h
		out.speedTotalMS1h = totalSpeedMS1h
		mean := totalSpeedMS1h / float64(totalSpeedSamples1h)
		out.latencyMS = roundMS(&mean)
	}

	// Consult modeldiagnostics per-channel probe history as supplemental metadata & fallback when routing buckets have 0 samples.
	diag := queryDiagnosticChannelFallback(db, modelName, ch.Id, now)
	out.diagnosticStatus = diag.status
	out.diagnosticAt = diag.at
	if out.samples24h == 0 && diag.samples24h > 0 && diag.successPct != nil {
		out.successPct = diag.successPct
		out.samples24h = diag.samples24h
		out.success24h = diag.success24h
		if diag.at != nil && *diag.at > out.lastObservationAt {
			out.lastObservationAt = *diag.at
		}
	}
	if out.samples1h == 0 && diag.samples1h > 0 && diag.latencyMS != nil {
		out.latencyMS = diag.latencyMS
		out.samples1h = diag.samples1h
		out.speedTotalMS1h = diag.totalMS1h
		out.responseKind = "response"
	}
	if out.health == "unknown" && diag.status != "" {
		if diag.status == "passed" {
			out.health = "normal"
		} else if diag.status == "partial" {
			out.health = "congested"
		}
	}
	return out
}

func primaryStageForProtocol(protocolClass string) string {
	if protocolClass == "async" {
		return string(model.RoutingStageTaskTerminal)
	}
	return string(model.RoutingStageAttempt)
}

func variantHasSamples(v service.CatalogVariant) bool {
	for _, obs := range v.Observation {
		if obs.Stage == primaryStageForProtocol(obs.Key.ProtocolClass) && (obs.Eligible > 0 || obs.SpeedSamples > 0) {
			return true
		}
	}
	return false
}

func cloneSanitizedObservations(in []smartrouting.RankObservation, now time.Time) []smartrouting.RankObservation {
	if len(in) == 0 {
		return nil
	}
	out := make([]smartrouting.RankObservation, len(in))
	copy(out, in)
	for i := range out {
		if !out[i].LastObservation.IsZero() && out[i].LastObservation.After(now) {
			out[i].LastObservation = now
		}
	}
	return out
}

func buildGroupRankCandidate(
	modelName string,
	group string,
	cand service.CatalogCandidate,
	hasCand bool,
	participatingItems []WorkspaceChannelItem,
	totalGroupChannels int,
	obsByChannelID map[int]channelObservationSummary,
	now time.Time,
) smartrouting.RankCandidate {
	rc := smartrouting.RankCandidate{Group: group}
	if hasCand {
		rc.Comparable = cand.Quote.Comparison == "available"
		rc.Cost = cand.Quote.Cost
	} else {
		for _, item := range participatingItems {
			if item.Quote.Comparison == "available" {
				cost := item.Quote.Cost
				if cost == 0 {
					if alt := channelPriceCost(item.Quote); alt < math.MaxFloat64 {
						cost = alt
					}
				}
				rc.Comparable = true
				rc.Cost = cost
				break
			}
		}
	}

	// Forward exact CatalogVariant.Observation when all channels in the group participate and
	// a single canonical variant owns the group's observations (avoids false mixed_provider_operation
	// from uncalled sibling endpoints enumerated by RoutingCatalog without a RequestPath).
	if hasCand && len(participatingItems) == totalGroupChannels && len(cand.Variants) > 0 {
		if len(cand.Variants) == 1 && variantHasSamples(cand.Variants[0]) {
			rc.Observations = cloneSanitizedObservations(cand.Variants[0].Observation, now)
			return rc
		}
		observed := make([]service.CatalogVariant, 0, len(cand.Variants))
		for _, v := range cand.Variants {
			if variantHasSamples(v) {
				observed = append(observed, v)
			}
		}
		if len(observed) == 1 {
			rc.Observations = cloneSanitizedObservations(observed[0].Observation, now)
			return rc
		}
	}

	// Fold participating channels' real observations into a single canonical RankObservation for this group.
	var eligible, success, speedSamples, active, sent60s, limited60s, maxLastObs int64
	var speedTotalMS float64
	var dominantSamples int64
	dominantProto := ""
	dominantProvider := ""
	dominantOp := ""
	for _, item := range participatingItems {
		obs, ok := obsByChannelID[item.ID]
		if !ok {
			continue
		}
		eligible += obs.samples24h
		success += obs.success24h
		speedSamples += obs.samples1h
		speedTotalMS += obs.speedTotalMS1h
		active += obs.active
		sent60s += obs.sent60s
		limited60s += obs.limited60s
		if obs.lastObservationAt > maxLastObs {
			maxLastObs = obs.lastObservationAt
		}
		weight := obs.samples24h
		if weight == 0 {
			weight = obs.samples1h
		}
		if obs.dominantProto != "" && (dominantProto == "" || weight >= dominantSamples) {
			dominantSamples = weight
			dominantProto = obs.dominantProto
			dominantProvider = obs.dominantProvider
			dominantOp = obs.dominantOp
		}
	}

	if eligible > 0 || speedSamples > 0 {
		switch dominantProto {
		case "sync", "stream", "async", "responses_ws", "realtime":
		default:
			dominantProto = "sync"
		}
		if dominantProvider == "" {
			dominantProvider = "builtin:0:v1"
		}
		if dominantOp == "" {
			dominantOp = "chat"
		}
		if success > eligible {
			success = eligible
		}
		if speedSamples > success {
			speedSamples = success
		}
		if limited60s > sent60s {
			limited60s = sent60s
		}
		meanMS := 0.0
		if speedSamples > 0 {
			meanMS = speedTotalMS / float64(speedSamples)
		}
		var lastObs time.Time
		if maxLastObs > 0 {
			lastObs = time.Unix(maxLastObs, 0)
			if lastObs.After(now) {
				lastObs = now
			}
		}
		rc.Observations = []smartrouting.RankObservation{{
			Key: smartrouting.RankKey{
				ClientModel:   modelName,
				BusinessGroup: group,
				ProtocolClass: dominantProto,
				ProviderKey:   dominantProvider,
				OperationKey:  dominantOp,
			},
			Stage:             primaryStageForProtocol(dominantProto),
			Eligible:          eligible,
			Success:           success,
			SpeedSamples:      speedSamples,
			MeanMS:            meanMS,
			Response1hSamples: speedSamples,
			Response1hMeanMS:  meanMS,
			LastObservation:   lastObs,
			ActiveKnown:       true,
			Active:            active,
			Sent60s:           sent60s,
			Limited60s:        limited60s,
		}}
		return rc
	}

	if hasCand && len(cand.Variants) == 1 {
		rc.Observations = cloneSanitizedObservations(cand.Variants[0].Observation, now)
	}
	return rc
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
	obsByChannelID := make(map[int]channelObservationSummary, len(chs))
	totalCountByGroup := make(map[string]int)
	excludedOut := make([]int, 0)
	participatingOut := make([]int, 0, len(chs))

	for _, ch := range chs {
		group := access.channelGroups[modelName][ch.Id]
		totalCountByGroup[group]++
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
		obsByChannelID[ch.Id] = obs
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

	// Align multi-group ordering with gateway smartrouting.Rank using real quotes & forwarded observations,
	// and reorder Channels + PriorityRank so EffectiveFirstChannel always matches Channels[0] (PriorityRank = 1).
	if effectiveStrategy != "manual" {
		participatingByGroup := make(map[string][]WorkspaceChannelItem)
		for _, chItem := range sorted {
			if chItem.Participating {
				participatingByGroup[chItem.Group] = append(participatingByGroup[chItem.Group], chItem)
			}
		}
		if len(participatingByGroup) > 1 {
			groupNames := make([]string, 0, len(participatingByGroup))
			for g := range participatingByGroup {
				groupNames = append(groupNames, g)
			}
			sort.Strings(groupNames)

			rankReq := smartrouting.RankRequest{
				Strategy:    autoStrategy,
				ClientModel: modelName,
				RequestID:   common.GetUUID(),
				Now:         now,
				Candidates:  make([]smartrouting.RankCandidate, 0, len(groupNames)),
			}
			for _, g := range groupNames {
				cand, hasCand := candByGroup[g]
				rankReq.Candidates = append(rankReq.Candidates, buildGroupRankCandidate(
					modelName,
					g,
					cand,
					hasCand,
					participatingByGroup[g],
					totalCountByGroup[g],
					obsByChannelID,
					now,
				))
			}
			if ranked, rankErr := smartrouting.Rank(rankReq); rankErr == nil && len(ranked.Candidates) > 0 {
				groupOrder := make(map[string]int, len(ranked.Candidates))
				for idx, rc := range ranked.Candidates {
					groupOrder[rc.Group] = idx
				}
				fallbackOrder := len(ranked.Candidates)
				sort.SliceStable(sorted, func(i, j int) bool {
					a, b := sorted[i], sorted[j]
					if a.Participating != b.Participating {
						return a.Participating
					}
					if !a.Participating {
						return false
					}
					oa, oka := groupOrder[a.Group]
					if !oka {
						oa = fallbackOrder
					}
					ob, okb := groupOrder[b.Group]
					if !okb {
						ob = fallbackOrder
					}
					return oa < ob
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
			}
		}
	}

	var first *WorkspaceChannelItem
	for i := range sorted {
		if sorted[i].Participating {
			copyFirst := sorted[i]
			first = &copyFirst
			break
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
