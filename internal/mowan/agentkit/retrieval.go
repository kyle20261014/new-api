package agentkit

import (
	"context"
	"encoding/binary"
	"errors"
	"math"
	"sort"
	"strings"
	"sync"
	"unicode"
)

const (
	rrfConstantK = 60.0
	bm25K1       = 1.5
	bm25B        = 0.75
)

var ErrNoEmbeddingChannel = errors.New("no enabled embedding channel configured")

// EmbeddingFunc calls internal gateway RelayFormatEmbedding to generate dense float32 vectors.
type EmbeddingFunc func(ctx context.Context, userID int, texts []string) (modelName string, vectors [][]float32, err error)

var (
	embeddingMu       sync.RWMutex
	embeddingExecutor EmbeddingFunc
)

func SetEmbeddingExecutor(fn EmbeddingFunc) {
	embeddingMu.Lock()
	defer embeddingMu.Unlock()
	embeddingExecutor = fn
}

func getEmbeddingExecutor() EmbeddingFunc {
	embeddingMu.RLock()
	defer embeddingMu.RUnlock()
	return embeddingExecutor
}

// TryEmbedTexts attempts dense embedding generation via the internal gateway Embedding Relay.
// When no embedding model/channel is configured or the call fails, it returns ( "", nil, false )
// so hybrid retrieval seamlessly degrades to pure BM25/keyword search without failing chat!
func TryEmbedTexts(ctx context.Context, userID int, texts []string) (string, [][]float32, bool) {
	if len(texts) == 0 {
		return "", nil, false
	}
	fn := getEmbeddingExecutor()
	if fn == nil {
		return "", nil, false
	}
	modelName, vecs, err := fn(ctx, userID, texts)
	if err != nil || len(vecs) != len(texts) {
		return "", nil, false
	}
	return modelName, vecs, true
}

// EncodeFloat32Vector encodes a float32 slice into compact little-endian IEEE-754 bytes
// compatible with SQLite BLOB, MySQL BLOB, and PostgreSQL BYTEA (A17).
func EncodeFloat32Vector(vec []float32) []byte {
	if len(vec) == 0 {
		return nil
	}
	buf := make([]byte, len(vec)*4)
	for i, v := range vec {
		binary.LittleEndian.PutUint32(buf[i*4:], math.Float32bits(v))
	}
	return buf
}

// DecodeFloat32Vector decodes a little-endian float32 BLOB/BYTEA payload back into []float32.
func DecodeFloat32Vector(blob []byte) []float32 {
	if len(blob) < 4 || len(blob)%4 != 0 {
		return nil
	}
	n := len(blob) / 4
	out := make([]float32, n)
	for i := range n {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(blob[i*4:]))
	}
	return out
}

// CosineSimilarity computes cosine similarity between two equal-dimension float32 vectors.
func CosineSimilarity(a, b []float32) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return 0
	}
	var dot, normA, normB float64
	for i := range a {
		fa := float64(a[i])
		fb := float64(b[i])
		dot += fa * fb
		normA += fa * fa
		normB += fb * fb
	}
	if normA <= 0 || normB <= 0 {
		return 0
	}
	return dot / (math.Sqrt(normA) * math.Sqrt(normB))
}

func isCJKChar(r rune) bool {
	return unicode.Is(unicode.Han, r) ||
		(r >= 0x3040 && r <= 0x30FF) ||
		(r >= 0xAC00 && r <= 0xD7A3)
}

// TokenizeForBM25 splits text into lowercased Latin/numeric words plus CJK unigrams
// and bigrams so Chinese/Japanese/Korean and English hybrid search both score accurately.
func TokenizeForBM25(text string) []string {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	tokens := make([]string, 0, 32)
	var wordBuf strings.Builder
	var cjkRun []rune

	flushWord := func() {
		if wordBuf.Len() > 0 {
			tokens = append(tokens, strings.ToLower(wordBuf.String()))
			wordBuf.Reset()
		}
	}
	flushCJK := func() {
		if len(cjkRun) == 0 {
			return
		}
		for i, r := range cjkRun {
			tokens = append(tokens, string(r))
			if i+1 < len(cjkRun) {
				tokens = append(tokens, string([]rune{r, cjkRun[i+1]}))
			}
		}
		cjkRun = cjkRun[:0]
	}

	for _, r := range text {
		switch {
		case isCJKChar(r):
			flushWord()
			cjkRun = append(cjkRun, r)
		case unicode.IsLetter(r) || unicode.IsNumber(r) || r == '_' || r == '-':
			flushCJK()
			wordBuf.WriteRune(unicode.ToLower(r))
		default:
			flushWord()
			flushCJK()
		}
	}
	flushWord()
	flushCJK()
	return tokens
}

// HybridDoc is a generic retrievable document (memory chunk or user memory).
type HybridDoc struct {
	ID            string
	Text          string
	EmbeddingBlob []byte
}

// HybridScore holds combined RRF fusion telemetry for a candidate document.
type HybridScore struct {
	ID          string
	RRFScore    float64
	BM25Score   float64
	VectorScore float64
	UsedVector  bool
}

// RankHybridRRF scores candidates using BM25 + optional float32 cosine similarity fused via
// Reciprocal Rank Fusion: `1/(60 + rank_vec) + 1/(60 + rank_bm25)`.
// When queryVec is nil/empty or candidates lack embeddings, gracefully degrades to pure BM25!
func RankHybridRRF(query string, queryVec []float32, docs []HybridDoc, topK int) []HybridScore {
	if len(docs) == 0 {
		return nil
	}
	if topK <= 0 {
		topK = 8
	}

	qTokens := TokenizeForBM25(query)
	qTermSet := make(map[string]struct{}, len(qTokens))
	for _, qt := range qTokens {
		qTermSet[qt] = struct{}{}
	}

	// Build BM25 corpus statistics.
	docCount := float64(len(docs))
	docFreq := make(map[string]int, len(qTermSet))
	docTermCounts := make([]map[string]int, len(docs))
	docLengths := make([]float64, len(docs))
	totalLen := 0.0

	for i, d := range docs {
		toks := TokenizeForBM25(d.Text)
		docLengths[i] = float64(len(toks))
		totalLen += docLengths[i]
		tf := make(map[string]int, len(toks))
		for _, tok := range toks {
			tf[tok]++
		}
		docTermCounts[i] = tf
		for qt := range qTermSet {
			if tf[qt] > 0 {
				docFreq[qt]++
			}
		}
	}
	avgDL := totalLen / docCount
	if avgDL <= 0 {
		avgDL = 1
	}

	bm25Scores := make([]float64, len(docs))
	for i := range docs {
		tfMap := docTermCounts[i]
		dl := docLengths[i]
		score := 0.0
		for qt := range qTermSet {
			tf := float64(tfMap[qt])
			if tf <= 0 {
				continue
			}
			df := float64(docFreq[qt])
			idf := math.Log((docCount-df+0.5)/(df+0.5) + 1.0)
			num := tf * (bm25K1 + 1.0)
			den := tf + bm25K1*(1.0-bm25B+bm25B*(dl/avgDL))
			score += idf * (num / den)
		}
		bm25Scores[i] = score
	}

	// Rank by BM25 descending.
	bm25Order := make([]int, 0, len(docs))
	for i := range docs {
		if bm25Scores[i] > 0 {
			bm25Order = append(bm25Order, i)
		}
	}
	sort.SliceStable(bm25Order, func(a, b int) bool {
		return bm25Scores[bm25Order[a]] > bm25Scores[bm25Order[b]]
	})
	bm25Rank := make(map[int]int, len(bm25Order))
	for r, idx := range bm25Order {
		bm25Rank[idx] = r + 1
	}

	// Optional vector cosine similarity ranking when queryVec & candidate blobs exist.
	vecScores := make([]float64, len(docs))
	vecOrder := make([]int, 0, len(docs))
	hasAnyVector := false
	if len(queryVec) > 0 {
		for i, d := range docs {
			candVec := DecodeFloat32Vector(d.EmbeddingBlob)
			if len(candVec) != len(queryVec) {
				continue
			}
			sim := CosineSimilarity(queryVec, candVec)
			vecScores[i] = sim
			if sim > 0 {
				hasAnyVector = true
				vecOrder = append(vecOrder, i)
			}
		}
	}
	sort.SliceStable(vecOrder, func(a, b int) bool {
		return vecScores[vecOrder[a]] > vecScores[vecOrder[b]]
	})
	vecRank := make(map[int]int, len(vecOrder))
	for r, idx := range vecOrder {
		vecRank[idx] = r + 1
	}

	// Fuse via RRF: 1/(k + rank_vec) + 1/(k + rank_bm25)
	results := make([]HybridScore, 0, len(docs))
	for i, d := range docs {
		rrf := 0.0
		usedVec := false
		if r, ok := bm25Rank[i]; ok {
			rrf += 1.0 / (rrfConstantK + float64(r))
		}
		if hasAnyVector {
			if r, ok := vecRank[i]; ok {
				rrf += 1.0 / (rrfConstantK + float64(r))
				usedVec = true
			}
		}
		if rrf <= 0 {
			continue
		}
		results = append(results, HybridScore{
			ID:          d.ID,
			RRFScore:    rrf,
			BM25Score:   bm25Scores[i],
			VectorScore: vecScores[i],
			UsedVector:  usedVec,
		})
	}

	sort.SliceStable(results, func(a, b int) bool {
		if results[a].RRFScore != results[b].RRFScore {
			return results[a].RRFScore > results[b].RRFScore
		}
		return results[a].BM25Score > results[b].BM25Score
	})
	if len(results) > topK {
		results = results[:topK]
	}
	return results
}
