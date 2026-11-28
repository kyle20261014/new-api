package agentkit

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/tokenkit"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	ChunkSourceDocument   = "document"
	ChunkSourcePastedText = "pasted_text"
	ChunkSourceHistory    = "history"
	ChunkSourceToolResult = "tool_result"

	defaultChunkTargetTokens = 1600
	defaultChunkOverlapChars = 200
)

type ChunkPiece struct {
	Heading    string
	Content    string
	TokenCount int
}

// SplitTextIntoChunks divides large text cleanly along headings and paragraphs
// while keeping each chunk near targetTokens (measured via tokenkit).
func SplitTextIntoChunks(modelName, text string, targetTokens int) []ChunkPiece {
	trimmed := strings.TrimSpace(text)
	if trimmed == "" {
		return nil
	}
	if targetTokens <= 200 {
		targetTokens = defaultChunkTargetTokens
	}

	lines := strings.Split(trimmed, "\n")
	var pieces []ChunkPiece
	var curBuf strings.Builder
	currentHeading := ""

	flush := func() {
		body := strings.TrimSpace(curBuf.String())
		if body == "" {
			curBuf.Reset()
			return
		}
		toks := tokenkit.Count(modelName, body)
		pieces = append(pieces, ChunkPiece{
			Heading:    currentHeading,
			Content:    body,
			TokenCount: toks,
		})
		// Carry small tail overlap for semantic continuity across chunk boundaries.
		runes := []rune(body)
		curBuf.Reset()
		if len(runes) > defaultChunkOverlapChars {
			curBuf.WriteString(string(runes[len(runes)-defaultChunkOverlapChars:]))
			curBuf.WriteByte('\n')
		}
	}

	for _, line := range lines {
		trimLine := strings.TrimSpace(line)
		if strings.HasPrefix(trimLine, "#") && len(trimLine) <= 200 {
			if curBuf.Len() > 0 && tokenkit.Count(modelName, curBuf.String()) >= targetTokens/3 {
				flush()
			}
			currentHeading = strings.TrimSpace(strings.TrimLeft(trimLine, "#"))
		}

		// Handle single giant lines without newlines cleanly by rune slicing.
		if tokenkit.Count(modelName, line) > targetTokens {
			if curBuf.Len() > 0 {
				flush()
			}
			runes := []rune(line)
			approxRunesPerChunk := max(400, targetTokens*2)
			for start := 0; start < len(runes); {
				end := min(len(runes), start+approxRunesPerChunk)
				seg := strings.TrimSpace(string(runes[start:end]))
				if seg != "" {
					pieces = append(pieces, ChunkPiece{
						Heading:    currentHeading,
						Content:    seg,
						TokenCount: tokenkit.Count(modelName, seg),
					})
				}
				if end >= len(runes) {
					break
				}
				next := end - min(defaultChunkOverlapChars, approxRunesPerChunk/4)
				if next <= start {
					next = end
				}
				start = next
			}
			continue
		}

		curBuf.WriteString(line)
		curBuf.WriteByte('\n')
		if tokenkit.Count(modelName, curBuf.String()) >= targetTokens {
			flush()
		}
	}
	if strings.TrimSpace(curBuf.String()) != "" {
		body := strings.TrimSpace(curBuf.String())
		pieces = append(pieces, ChunkPiece{
			Heading:    currentHeading,
			Content:    body,
			TokenCount: tokenkit.Count(modelName, body),
		})
	}
	return pieces
}

type IndexContentInput struct {
	UserID         int
	ConversationID string
	ModelName      string
	SourceType     string // document | pasted_text | history | tool_result
	SourceID       string
	SourceTitle    string
	FullText       string
	ChunkThreshold int
	TargetTokens   int
	Meta           map[string]any
}

type IndexedContentSummary struct {
	Chunked        bool
	TotalTokens    int
	ChunkCount     int
	SourceID       string
	SourceTitle    string
	DirectoryLines []string
	HeadPreview    string
}

// IndexOversizedContent checks token count against ChunkThreshold; if exceeded,
// persists chunks + optional float32 embeddings into `mowan_memory_chunks` and
// returns a compact structural directory & head preview for the prompt (A17).
func IndexOversizedContent(ctx context.Context, db *gorm.DB, in IndexContentInput) (*IndexedContentSummary, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	totalTokens := tokenkit.Count(in.ModelName, in.FullText)
	if in.ChunkThreshold <= 0 || totalTokens <= in.ChunkThreshold {
		return &IndexedContentSummary{
			Chunked:     false,
			TotalTokens: totalTokens,
			SourceID:    in.SourceID,
			SourceTitle: in.SourceTitle,
		}, nil
	}

	target := in.TargetTokens
	if target <= 0 {
		target = min(defaultChunkTargetTokens, max(400, in.ChunkThreshold/4))
	}
	pieces := SplitTextIntoChunks(in.ModelName, in.FullText, target)
	if len(pieces) == 0 {
		return &IndexedContentSummary{Chunked: false, TotalTokens: totalTokens}, nil
	}

	// Replace existing chunks for this (user, conversation, source_type, source_id) idempotently.
	_ = db.WithContext(ctx).
		Where("user_id = ? AND conversation_id = ? AND source_type = ? AND source_id = ?",
			in.UserID, in.ConversationID, in.SourceType, in.SourceID).
		Delete(&MemoryChunk{}).Error

	texts := make([]string, len(pieces))
	for i, p := range pieces {
		texts[i] = p.Content
	}
	embModel, vecs, hasVecs := TryEmbedTexts(ctx, in.UserID, texts)

	now := time.Now().Unix()
	rows := make([]MemoryChunk, 0, len(pieces))
	dirLines := make([]string, 0, min(len(pieces), 40))
	for i, p := range pieces {
		var blob []byte
		if hasVecs && i < len(vecs) {
			blob = EncodeFloat32Vector(vecs[i])
		}
		meta := workspace.JSONAnyMap{}
		for k, v := range in.Meta {
			meta[k] = v
		}
		rows = append(rows, MemoryChunk{
			ID:             "chk_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
			UserID:         in.UserID,
			ConversationID: in.ConversationID,
			SourceType:     in.SourceType,
			SourceID:       in.SourceID,
			SourceTitle:    in.SourceTitle,
			ChunkIndex:     i,
			Heading:        p.Heading,
			Content:        p.Content,
			TokenCount:     p.TokenCount,
			EmbeddingBlob:  blob,
			EmbeddingModel: embModel,
			Meta:           meta,
			CreatedAt:      now,
		})
		if len(dirLines) < 40 {
			label := p.Heading
			if label == "" {
				label = truncateRunesClean(strings.ReplaceAll(p.Content, "\n", " "), 80)
			}
			dirLines = append(dirLines, fmt.Sprintf("- Chunk #%d (~%d tokens): %s", i, p.TokenCount, label))
		}
	}
	if err := db.WithContext(ctx).Create(&rows).Error; err != nil {
		return nil, err
	}

	headPreview := truncateRunesClean(strings.TrimSpace(in.FullText), 800)
	return &IndexedContentSummary{
		Chunked:        true,
		TotalTokens:    totalTokens,
		ChunkCount:     len(rows),
		SourceID:       in.SourceID,
		SourceTitle:    in.SourceTitle,
		DirectoryLines: dirLines,
		HeadPreview:    headPreview,
	}, nil
}

// DocumentContextResult describes how an attached document was prepared for the prompt.
type DocumentContextResult struct {
	PromptInjection string
	Chunked         bool
	UsedSummary     bool
	UsedOutline     bool
	ChunkCount      int
	TotalTokens     int
	Outline         []docproc.OutlineItem
}

// DocSummarizerFunc generates a concise summary using the user's selected gateway chat model (real billing).
type DocSummarizerFunc func(ctx context.Context, filename string, docText string) (string, error)

// PrepareDocumentForContext parses an attached document via Wave-2 docproc.DefaultEngine(),
// applies 70%-clamped smart-context chunking into `mowan_memory_chunks`, and implements
// the exact `doc_auto_summary` ON (cached model summary) vs OFF (structural Outline fallback) rule (A17).
func PrepareDocumentForContext(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	conversationID string,
	modelName string,
	asset workspace.WorkspaceAsset,
	rawBytes []byte,
	eff EffectiveSettings,
	summarizer DocSummarizerFunc,
) (*DocumentContextResult, error) {
	parsed, err := docproc.DefaultEngine().ParseDocument(docproc.WithUserID(ctx, userID), asset.Name, rawBytes, docproc.ParseOptions{})
	if err != nil {
		return nil, err
	}
	fullText := strings.TrimSpace(parsed.Text)
	if fullText == "" {
		return &DocumentContextResult{
			PromptInjection: fmt.Sprintf("[Attached Document: %s (%d bytes) — no extractable text]", asset.Name, asset.SizeBytes),
		}, nil
	}

	totalTokens := tokenkit.Count(modelName, fullText)
	outline := parsed.Outline
	if len(outline) == 0 {
		outline = extractFallbackOutline(fullText)
	}

	// If SmartContextOpt is OFF or document fits within effectiveDocThreshold, inline directly.
	if !eff.SmartContextOpt || totalTokens <= eff.EffectiveDocChunkThreshold {
		return &DocumentContextResult{
			PromptInjection: fmt.Sprintf("[Document: %s (%d tokens)]\n%s", asset.Name, totalTokens, fullText),
			Chunked:         false,
			TotalTokens:     totalTokens,
			Outline:         outline,
		}, nil
	}

	// Oversized document: chunk into mowan_memory_chunks (Target #1).
	indexed, err := IndexOversizedContent(ctx, db, IndexContentInput{
		UserID:         userID,
		ConversationID: conversationID,
		ModelName:      modelName,
		SourceType:     ChunkSourceDocument,
		SourceID:       asset.ID,
		SourceTitle:    asset.Name,
		FullText:       fullText,
		ChunkThreshold: eff.EffectiveDocChunkThreshold,
		Meta: map[string]any{
			"page_count":  parsed.PageCount,
			"engine_used": parsed.EngineUsed,
		},
	})
	if err != nil {
		return nil, err
	}

	outlineText := formatOutlineText(outline)

	// Branch A: doc_auto_summary == ON -> use or create permanently cached summary (billed once).
	if eff.DocAutoSummary {
		summaryText, cacheHit := loadCachedDocSummary(ctx, db, userID, asset.ID)
		if !cacheHit {
			aiGenerated := false
			if summarizer != nil {
				if generated, sErr := summarizer(ctx, asset.Name, truncateRunesClean(fullText, 12000)); sErr == nil && strings.TrimSpace(generated) != "" {
					summaryText = strings.TrimSpace(generated)
					aiGenerated = true
				}
			}
			if summaryText == "" {
				summaryText = buildHeuristicSummary(asset.Name, outline, indexed.HeadPreview)
			}
			// Only permanently cache genuine AI-generated summaries so transient summarizer
			// errors or missing executors never poison mowan_doc_summary_cache.
			if aiGenerated {
				saveCachedDocSummary(ctx, db, userID, asset.ID, modelName, summaryText, outline, totalTokens)
			}
		}

		var b strings.Builder
		b.WriteString(fmt.Sprintf("[Large Document Externalized: %s | asset_id=%s | %d tokens | %d chunks]\n", asset.Name, asset.ID, totalTokens, indexed.ChunkCount))
		b.WriteString("Summary (cached):\n")
		b.WriteString(summaryText)
		b.WriteString("\n\nChunk Directory (call `fetch_memory_chunk` with source_id=\"")
		b.WriteString(asset.ID)
		b.WriteString("\" and chunk_index to read exact sections):\n")
		b.WriteString(strings.Join(indexed.DirectoryLines, "\n"))
		return &DocumentContextResult{
			PromptInjection: b.String(),
			Chunked:         true,
			UsedSummary:     true,
			ChunkCount:      indexed.ChunkCount,
			TotalTokens:     totalTokens,
			Outline:         outline,
		}, nil
	}

	// Branch B: doc_auto_summary == OFF -> inject structural Outline + chunk directory (A17).
	var b strings.Builder
	b.WriteString(fmt.Sprintf("[Large Document Externalized (Auto-Summary OFF): %s | asset_id=%s | %d tokens | %d chunks]\n", asset.Name, asset.ID, totalTokens, indexed.ChunkCount))
	b.WriteString("Document Outline:\n")
	if outlineText != "" {
		b.WriteString(outlineText)
	} else {
		b.WriteString("- (No explicit headings detected; inspect chunks below)\n")
	}
	b.WriteString("\nChunk Directory (call `fetch_memory_chunk` with source_id=\"")
	b.WriteString(asset.ID)
	b.WriteString("\" and chunk_index or `search_conversation_history` to read exact text on demand):\n")
	b.WriteString(strings.Join(indexed.DirectoryLines, "\n"))

	return &DocumentContextResult{
		PromptInjection: b.String(),
		Chunked:         true,
		UsedOutline:     true,
		ChunkCount:      indexed.ChunkCount,
		TotalTokens:     totalTokens,
		Outline:         outline,
	}, nil
}

func extractFallbackOutline(text string) []docproc.OutlineItem {
	lines := strings.Split(text, "\n")
	out := make([]docproc.OutlineItem, 0, 16)
	page := 1
	for _, line := range lines {
		t := strings.TrimSpace(line)
		if strings.HasPrefix(t, "--- Page ") {
			page++
			continue
		}
		if strings.HasPrefix(t, "#") {
			level := 0
			for _, ch := range t {
				if ch == '#' {
					level++
				} else {
					break
				}
			}
			title := strings.TrimSpace(t[level:])
			if title != "" {
				out = append(out, docproc.OutlineItem{
					Level: clampInt(level, 1, 6),
					Title: truncateRunesClean(title, 120),
					Page:  page,
				})
			}
		}
		if len(out) >= 40 {
			break
		}
	}
	return out
}

func formatOutlineText(outline []docproc.OutlineItem) string {
	if len(outline) == 0 {
		return ""
	}
	var b strings.Builder
	for i, item := range outline {
		if i >= 40 {
			break
		}
		indent := strings.Repeat("  ", max(0, item.Level-1))
		if item.Page > 0 {
			b.WriteString(fmt.Sprintf("%s- %s (p.%d)\n", indent, item.Title, item.Page))
		} else {
			b.WriteString(fmt.Sprintf("%s- %s\n", indent, item.Title))
		}
	}
	return b.String()
}

func buildHeuristicSummary(filename string, outline []docproc.OutlineItem, headPreview string) string {
	var b strings.Builder
	b.WriteString(fmt.Sprintf("Document %s overview.", filename))
	if len(outline) > 0 {
		b.WriteString(" Sections: ")
		names := make([]string, 0, min(len(outline), 8))
		for i := 0; i < len(outline) && i < 8; i++ {
			names = append(names, outline[i].Title)
		}
		b.WriteString(strings.Join(names, "; "))
		b.WriteString(".")
	}
	if headPreview != "" {
		b.WriteString("\nExcerpt: ")
		b.WriteString(truncateRunesClean(headPreview, 360))
	}
	return b.String()
}

func loadCachedDocSummary(ctx context.Context, db *gorm.DB, userID int, assetID string) (string, bool) {
	if db == nil || assetID == "" {
		return "", false
	}
	var row DocumentSummaryCache
	if err := db.WithContext(ctx).First(&row, "user_id = ? AND asset_id = ?", userID, assetID).Error; err != nil {
		return "", false
	}
	if strings.TrimSpace(row.Summary) == "" {
		return "", false
	}
	return row.Summary, true
}

func saveCachedDocSummary(ctx context.Context, db *gorm.DB, userID int, assetID, modelName, summary string, outline []docproc.OutlineItem, totalTokens int) {
	if db == nil || assetID == "" {
		return
	}
	outlineBytes, _ := common.Marshal(outline)
	row := DocumentSummaryCache{
		ID:          "dsum_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		UserID:      userID,
		AssetID:     assetID,
		ModelName:   modelName,
		Summary:     summary,
		OutlineJSON: string(outlineBytes),
		TotalTokens: totalTokens,
		CreatedAt:   time.Now().Unix(),
	}
	_ = db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "asset_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"model_name", "summary", "outline_json", "total_tokens"}),
	}).Create(&row).Error
}

// ChunkSearchHit carries a retrieved chunk plus explicit conversation provenance for cross-chat recall.
type ChunkSearchHit struct {
	ChunkID           string  `json:"chunk_id"`
	ConversationID    string  `json:"conversation_id"`
	ConversationTitle string  `json:"conversation_title,omitempty"`
	SourceType        string  `json:"source_type"`
	SourceID          string  `json:"source_id"`
	SourceTitle       string  `json:"source_title"`
	ChunkIndex        int     `json:"chunk_index"`
	Heading           string  `json:"heading,omitempty"`
	Content           string  `json:"content"`
	Score             float64 `json:"score"`
	UsedVector        bool    `json:"used_vector"`
}

// FetchMemoryChunk fetches an exact chunk by source_id and chunk_index for the authenticated user.
func FetchMemoryChunk(ctx context.Context, db *gorm.DB, userID int, conversationID, sourceID string, chunkIndex int) (*MemoryChunk, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	q := db.WithContext(ctx).Where("user_id = ? AND source_id = ? AND chunk_index = ?", userID, strings.TrimSpace(sourceID), chunkIndex)
	if strings.TrimSpace(conversationID) != "" {
		q = q.Where("conversation_id = ?", strings.TrimSpace(conversationID))
	}
	var chunk MemoryChunk
	if err := q.First(&chunk).Error; err != nil {
		return nil, err
	}
	return &chunk, nil
}

// SearchChunksHybrid runs 3-DB hybrid RRF retrieval over `mowan_memory_chunks`
// (and live conversation messages when searching conversation/cross-conversation history).
func SearchChunksHybrid(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	conversationID string,
	crossConversation bool,
	query string,
	limit int,
) ([]ChunkSearchHit, bool, error) {
	if db == nil {
		return nil, false, errors.New("agentkit database unavailable")
	}
	if limit <= 0 || limit > 20 {
		limit = 6
	}
	query = strings.TrimSpace(query)
	if query == "" {
		return []ChunkSearchHit{}, false, nil
	}

	var queryVec []float32
	_, qVecs, hasVec := TryEmbedTexts(ctx, userID, []string{query})
	if hasVec && len(qVecs) == 1 {
		queryVec = qVecs[0]
	}

	// 1. Load externalized memory chunks scoped by user (+ conversation unless cross-chat).
	chunkQ := db.WithContext(ctx).Where("user_id = ?", userID)
	if !crossConversation && conversationID != "" {
		chunkQ = chunkQ.Where("conversation_id = ?", conversationID)
	}
	var chunks []MemoryChunk
	if err := chunkQ.Order("created_at desc").Limit(500).Find(&chunks).Error; err != nil {
		return nil, false, err
	}

	// 2. Also include cloud conversation messages so recent/historical turns not yet chunked are searchable too.
	msgQ := db.WithContext(ctx).Where("user_id = ? AND role IN ?", userID, []string{"user", "assistant"})
	if !crossConversation && conversationID != "" {
		msgQ = msgQ.Where("conversation_id = ?", conversationID)
	}
	var msgs []workspace.WorkspaceMessage
	_ = msgQ.Order("created_at desc").Limit(400).Find(&msgs).Error

	// Map conversation titles for explicit provenance labeling (especially cross-conversation recall).
	convTitleByID := map[string]string{}
	var convs []workspace.WorkspaceConversation
	_ = db.WithContext(ctx).Select("id, title").Where("user_id = ?", userID).Find(&convs).Error
	for _, cv := range convs {
		convTitleByID[cv.ID] = cv.Title
	}

	docs := make([]HybridDoc, 0, len(chunks)+len(msgs))
	hitMeta := make(map[string]ChunkSearchHit, len(chunks)+len(msgs))
	for _, ch := range chunks {
		key := "chunk:" + ch.ID
		docs = append(docs, HybridDoc{
			ID:            key,
			Text:          ch.SourceTitle + " " + ch.Heading + "\n" + ch.Content,
			EmbeddingBlob: ch.EmbeddingBlob,
		})
		hitMeta[key] = ChunkSearchHit{
			ChunkID:           ch.ID,
			ConversationID:    ch.ConversationID,
			ConversationTitle: convTitleByID[ch.ConversationID],
			SourceType:        ch.SourceType,
			SourceID:          ch.SourceID,
			SourceTitle:       ch.SourceTitle,
			ChunkIndex:        ch.ChunkIndex,
			Heading:           ch.Heading,
			Content:           ch.Content,
		}
	}
	for _, m := range msgs {
		if strings.TrimSpace(m.Content) == "" {
			continue
		}
		key := "msg:" + m.ID
		docs = append(docs, HybridDoc{
			ID:   key,
			Text: m.Content,
		})
		hitMeta[key] = ChunkSearchHit{
			ChunkID:           m.ID,
			ConversationID:    m.ConversationID,
			ConversationTitle: convTitleByID[m.ConversationID],
			SourceType:        ChunkSourceHistory,
			SourceID:          m.ID,
			SourceTitle:       convTitleByID[m.ConversationID],
			ChunkIndex:        m.TurnIndex,
			Content:           m.Content,
		}
	}

	ranked := RankHybridRRF(query, queryVec, docs, limit)
	out := make([]ChunkSearchHit, 0, len(ranked))
	usedAnyVec := false
	for _, r := range ranked {
		item := hitMeta[r.ID]
		item.Score = r.RRFScore
		item.UsedVector = r.UsedVector
		if r.UsedVector {
			usedAnyVec = true
		}
		out = append(out, item)
	}
	return out, usedAnyVec, nil
}

func truncateRunesClean(s string, maxRunes int) string {
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return string(runes[:maxRunes])
}
