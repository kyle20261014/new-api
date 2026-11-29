package workspace

import (
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func newTestChatAssetsEngine(userID int, role int) *gin.Engine {
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		if userID > 0 {
			c.Set("id", userID)
			c.Set("role", role)
		}
		c.Next()
	})
	ws := engine.Group("/api/mowan/workspace")
	RegisterChatAssetRoutes(ws)
	ws.GET("/assets/:id/content", ServeAssetContent)
	return engine
}

func makeValidWAVBytes() []byte {
	// Minimal valid RIFF/WAVE header + 16 samples of PCM silence so mimetype detects audio/wav.
	var buf bytes.Buffer
	dataSize := uint32(32)
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+dataSize))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16)) // PCM chunk size
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))  // PCM format
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))  // mono
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16000))
	_ = binary.Write(&buf, binary.LittleEndian, uint32(32000))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(2))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(16))
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, dataSize)
	buf.Write(make([]byte, dataSize))
	return buf.Bytes()
}

func performMultipartAssetUpload(t *testing.T, engine *gin.Engine, endpoint, filename, contentType string, data []byte, fields map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	h := make(textproto.MIMEHeader)
	h.Set("Content-Disposition", `form-data; name="file"; filename="`+filename+`"`)
	if contentType != "" {
		h.Set("Content-Type", contentType)
	}
	part, err := mw.CreatePart(h)
	require.NoError(t, err)
	_, err = part.Write(data)
	require.NoError(t, err)
	for k, v := range fields {
		require.NoError(t, mw.WriteField(k, v))
	}
	require.NoError(t, mw.Close())

	req := httptest.NewRequest(http.MethodPost, endpoint, &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	return rec
}

func TestLocalFSAndS3BlobStoreAndPathTraversal(t *testing.T) {
	ctx := context.Background()
	store, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "blobs"))
	require.NoError(t, err)
	assert.Equal(t, "localfs", store.Driver())

	// Reject path traversal & illegal keys strictly.
	for _, badKey := range []string{
		"",
		"../secret.txt",
		"u1/../../etc/passwd",
		"/abs/path.png",
		`u1\win\path.png`,
		"C:/drive/escape.png",
		"u1/bad\x00key.png",
		"u1/./file.png",
	} {
		_, putErr := store.Put(ctx, badKey, bytes.NewReader([]byte("x")), "text/plain")
		assert.ErrorIs(t, putErr, ErrInvalidBlobKey, "expected invalid key error for %q", badKey)
	}

	payload := []byte("0123456789abcdefghijklmnopqrstuvwxyz")
	meta, err := store.Put(ctx, "u10/video/clip.bin", bytes.NewReader(payload), "application/octet-stream")
	require.NoError(t, err)
	assert.Equal(t, int64(len(payload)), meta.Size)
	assert.NotEmpty(t, meta.SHA256)

	statMeta, err := store.Stat(ctx, "u10/video/clip.bin")
	require.NoError(t, err)
	assert.Equal(t, int64(len(payload)), statMeta.Size)

	// Open seekable stream
	rs, openMeta, err := store.Open(ctx, "u10/video/clip.bin")
	require.NoError(t, err)
	assert.Equal(t, int64(len(payload)), openMeta.Size)
	all, err := io.ReadAll(rs)
	require.NoError(t, err)
	require.NoError(t, rs.Close())
	assert.Equal(t, payload, all)

	// GetRange inclusive [10, 15] -> "abcdef"
	rc, _, err := store.GetRange(ctx, "u10/video/clip.bin", 10, 15)
	require.NoError(t, err)
	sliceBytes, err := io.ReadAll(rc)
	require.NoError(t, err)
	require.NoError(t, rc.Close())
	assert.Equal(t, []byte("abcdef"), sliceBytes)

	// Delete removes blob
	require.NoError(t, store.Delete(ctx, "u10/video/clip.bin"))
	_, err = store.Stat(ctx, "u10/video/clip.bin")
	assert.ErrorIs(t, err, ErrBlobNotFound)

	// S3BlobStore config validation and wiring
	_, err = NewS3BlobStore(S3BlobConfig{})
	assert.Error(t, err)

	s3Store, err := NewS3BlobStore(S3BlobConfig{
		Bucket:         "mowan-test-bucket",
		Region:         "us-east-1",
		Endpoint:       "http://127.0.0.1:9000",
		AccessKey:      "minioadmin",
		SecretKey:      "minioadmin",
		Prefix:         "workspace/",
		ForcePathStyle: true,
	})
	require.NoError(t, err)
	assert.Equal(t, "s3", s3Store.Driver())
	objKey, err := s3Store.objectKey("u1/image/ast_1.png")
	require.NoError(t, err)
	assert.Equal(t, "workspace/u1/image/ast_1.png", objKey)
	_, err = s3Store.objectKey("../escape.png")
	assert.ErrorIs(t, err, ErrInvalidBlobKey)
}

func TestAssetValidationSVGSanitizationAndSizeLimits(t *testing.T) {
	// Per-type hard byte limits
	assert.Equal(t, int64(20*1024*1024), AssetLimitForKind("image"))
	assert.Equal(t, int64(50*1024*1024), AssetLimitForKind("audio"))
	assert.Equal(t, int64(100*1024*1024), AssetLimitForKind("document"))
	assert.Equal(t, int64(300*1024*1024), AssetLimitForKind("video"))

	// Valid PNG passes magic-byte validation
	pngBytes := makeValidPNGBytes(t)
	validated, err := ValidateAssetUpload("hero.png", "image/png", pngBytes)
	require.NoError(t, err)
	assert.Equal(t, "image", validated.Kind)
	assert.Equal(t, "image/png", validated.MimeType)

	// Spoofed MIME: plain text claiming to be image/png or .png MUST be rejected!
	_, err = ValidateAssetUpload("fake.png", "image/png", []byte("plain text pretending to be png"))
	assert.Error(t, err)

	// HTML / active script MUST be rejected even with .txt extension!
	_, err = ValidateAssetUpload("note.txt", "text/plain", []byte("<!DOCTYPE html><html><body><script>alert(1)</script></body></html>"))
	assert.Error(t, err)

	// SVG sanitization strips <script>, event handlers, javascript: href, and <foreignObject>
	dirtySVG := []byte(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)"><script>alert('xss')</script><foreignObject><div>bad</div></foreignObject><a xlink:href="javascript:alert(2)"><rect width="10" height="10" onclick="evil()"/></a></svg>`)
	svgVal, err := ValidateAssetUpload("icon.svg", "image/svg+xml", dirtySVG)
	require.NoError(t, err)
	assert.Equal(t, "image", svgVal.Kind)
	assert.Equal(t, "image/svg+xml", svgVal.MimeType)
	cleanStr := string(svgVal.Data)
	assert.NotContains(t, cleanStr, "<script")
	assert.NotContains(t, cleanStr, "onclick")
	assert.NotContains(t, cleanStr, "onload")
	assert.NotContains(t, cleanStr, "javascript:")
	assert.NotContains(t, cleanStr, "foreignObject")
	assert.Contains(t, cleanStr, "<rect")

	// A5-SECURITY-1 regression: slash-separated event handlers MUST be rejected (no surviving onload)
	_, err = ValidateAssetUpload("slash-quoted.svg", "image/svg+xml", []byte(`<svg/onload="alert(1)"><rect/></svg>`))
	assert.Error(t, err, "malformed <svg/onload=...> must be rejected")

	_, err = ValidateAssetUpload("slash-unquoted.svg", "image/svg+xml", []byte(`<svg/onload=alert(1)>`))
	assert.Error(t, err, "unquoted <svg/onload=alert(1)> must be rejected")

	// A5-SECURITY-1 regression: >2KB XML comment prefix before <svg><script> MUST NOT bypass detection or store active script as application/xml
	longComment := "<!--" + string(bytes.Repeat([]byte("A"), 2500)) + "-->"
	commentPrefixedSVG := []byte(longComment + `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="12" height="12"/></svg>`)
	prefixedVal, err := ValidateAssetUpload("disguised.xml", "application/xml", commentPrefixedSVG)
	require.NoError(t, err)
	assert.Equal(t, "image/svg+xml", prefixedVal.MimeType)
	assert.NotContains(t, string(prefixedVal.Data), "<script")
	assert.NotContains(t, string(prefixedVal.Data), "alert(1)")
	assert.Contains(t, string(prefixedVal.Data), "<rect")

	// >2KB comment before active HTML/script XML MUST be rejected
	commentPrefixedHTML := []byte(longComment + `<html><script>alert(1)</script></html>`)
	_, err = ValidateAssetUpload("disguised-html.xml", "application/xml", commentPrefixedHTML)
	assert.Error(t, err)

	// A5-SECURITY-1 regression: data:text/html and HTML-entity-obfuscated javascript: URIs MUST be stripped
	obfuscatedSVG := []byte(`<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="4" height="4"/></a><a href="data:text/html,&lt;script&gt;alert(2)&lt;/script&gt;"><circle r="2"/></a><rect style="background:url(https://evil.example/x);width:expression(alert(3))" width="5" height="5"/></svg>`)
	obfVal, err := ValidateAssetUpload("obfuscated.svg", "image/svg+xml", obfuscatedSVG)
	require.NoError(t, err)
	obfStr := string(obfVal.Data)
	assert.NotContains(t, obfStr, "javascript:")
	assert.NotContains(t, obfStr, "data:text/html")
	assert.NotContains(t, obfStr, "expression(")
	assert.NotContains(t, obfStr, "https://evil.example")
	assert.Contains(t, obfStr, "<rect")
	assert.Contains(t, obfStr, "<circle")

	// DOCTYPE / XXE directive in SVG MUST be rejected
	xxeSVG := []byte(`<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>`)
	_, err = ValidateAssetUpload("xxe.svg", "image/svg+xml", xxeSVG)
	assert.Error(t, err)

	// Oversized image (>20 MB) rejected even with valid PNG magic header
	oversizedPNG := make([]byte, MaxAssetImageBytes+64)
	copy(oversizedPNG, pngBytes)
	_, err = ValidateAssetUpload("huge.png", "image/png", oversizedPNG)
	assert.Error(t, err)

	// PG-safe driver.Valuer checks for new JSON types
	anyMapVal, err := (JSONAnyMap{"origin": "generated"}).Value()
	require.NoError(t, err)
	_, isStr := anyMapVal.(string)
	assert.True(t, isStr)

	attSliceVal, err := (JSONAssetRefSlice{{AssetID: "ast_1", Kind: "image", Name: "a.png"}}).Value()
	require.NoError(t, err)
	_, isStr = attSliceVal.(string)
	assert.True(t, isStr)
}

func TestAssetCRUDRangeStreamingOwnerIsolationAnd30DayCleanup(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	blobStore, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "asset-blobs"))
	require.NoError(t, err)
	prevStore := DefaultBlobStore()
	SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { SetDefaultBlobStore(prevStore) })

	alice := model.User{Id: 201, Username: "alice_assets", AffCode: "ALICE1", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	bob := model.User{Id: 202, Username: "bob_assets", AffCode: "BOB002", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&alice).Error)
	require.NoError(t, db.Create(&bob).Error)

	aliceEngine := newTestChatAssetsEngine(alice.Id, alice.Role)
	bobEngine := newTestChatAssetsEngine(bob.Id, bob.Role)

	// 1. Upload PNG with semantic_tag = character
	pngBytes := makeValidPNGBytes(t)
	rec := performMultipartAssetUpload(t, aliceEngine, "/api/mowan/workspace/assets/upload", "hero.png", "image/png", pngBytes, map[string]string{
		"name":         "Hero Portrait",
		"description":  "Main protagonist reference",
		"semantic_tag": "character",
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var uploadResp struct {
		Success bool     `json:"success"`
		Data    AssetDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &uploadResp))
	require.True(t, uploadResp.Success)
	imgAsset := uploadResp.Data
	assert.Equal(t, "image", imgAsset.Kind)
	assert.Equal(t, "character", imgAsset.SemanticTag)
	assert.False(t, imgAsset.Permanent)
	require.NotNil(t, imgAsset.ExpiresAt)
	assert.True(t, imgAsset.ExpiresAt.After(time.Now().Add(29*24*time.Hour)))

	// 2. Spoofed MIME returns 400
	spoofRec := performMultipartAssetUpload(t, aliceEngine, "/api/mowan/workspace/assets/upload", "bad.png", "image/png", []byte("not a png"), nil)
	assert.Equal(t, http.StatusBadRequest, spoofRec.Code)

	// 3. Create permanent text asset (<= 5000 chars)
	textRec := performJSONRequest(t, aliceEngine, http.MethodPost, "/api/mowan/workspace/assets/text", map[string]any{
		"name":         "System Style Guide",
		"description":  "Reusable prompt snippet",
		"text_content": "Always answer concisely with structured markdown headings.",
	})
	require.Equal(t, http.StatusOK, textRec.Code, textRec.Body.String())
	var textResp struct {
		Success bool     `json:"success"`
		Data    AssetDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(textRec.Body.Bytes(), &textResp))
	textAsset := textResp.Data
	assert.Equal(t, "text", textAsset.Kind)
	assert.True(t, textAsset.Permanent)
	assert.Nil(t, textAsset.ExpiresAt)

	// Reject text asset > 5000 runes
	tooLongText := make([]rune, MaxTextAssetRunes+1)
	for i := range tooLongText {
		tooLongText[i] = 'a'
	}
	tooLongRec := performJSONRequest(t, aliceEngine, http.MethodPost, "/api/mowan/workspace/assets/text", map[string]any{
		"name":         "Overflow",
		"text_content": string(tooLongText),
	})
	assert.Equal(t, http.StatusBadRequest, tooLongRec.Code)

	// 4. Range streaming on uploaded audio asset
	wavBytes := makeValidWAVBytes()
	audioRec := performMultipartAssetUpload(t, aliceEngine, "/api/mowan/workspace/assets/upload", "voice.wav", "audio/wav", wavBytes, map[string]string{
		"name": "Voice Clip",
	})
	require.Equal(t, http.StatusOK, audioRec.Code, audioRec.Body.String())
	var audioResp struct {
		Success bool     `json:"success"`
		Data    AssetDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(audioRec.Body.Bytes(), &audioResp))
	audioAsset := audioResp.Data

	rangeReq := httptest.NewRequest(http.MethodGet, audioAsset.URL, nil)
	rangeReq.Header.Set("Range", "bytes=0-11")
	rangeRec := httptest.NewRecorder()
	aliceEngine.ServeHTTP(rangeRec, rangeReq)
	assert.Equal(t, http.StatusPartialContent, rangeRec.Code)
	assert.Equal(t, "nosniff", rangeRec.Header().Get("X-Content-Type-Options"))
	assert.Equal(t, wavBytes[:12], rangeRec.Body.Bytes())

	// 5. Strict Owner Isolation: Bob gets 403 on Alice's asset metadata, update, content, and delete
	bobContentReq := httptest.NewRequest(http.MethodGet, imgAsset.URL, nil)
	bobContentRec := httptest.NewRecorder()
	bobEngine.ServeHTTP(bobContentRec, bobContentReq)
	assert.Equal(t, http.StatusForbidden, bobContentRec.Code)

	bobDelRec := performJSONRequest(t, bobEngine, http.MethodDelete, "/api/mowan/workspace/assets/"+imgAsset.ID, nil)
	assert.Equal(t, http.StatusForbidden, bobDelRec.Code)

	// 6. Filter by semantic_tag
	filterReq := httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/assets?kind=image&semantic_tag=character", nil)
	filterRec := httptest.NewRecorder()
	aliceEngine.ServeHTTP(filterRec, filterReq)
	require.Equal(t, http.StatusOK, filterRec.Code)
	var listResp struct {
		Success bool `json:"success"`
		Data    struct {
			Items []AssetDTO `json:"items"`
			Total int64      `json:"total"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(filterRec.Body.Bytes(), &listResp))
	require.Len(t, listResp.Data.Items, 1)
	assert.Equal(t, imgAsset.ID, listResp.Data.Items[0].ID)

	// 7. 30-day Expiration Cleanup System Task:
	// Backdate imgAsset to expired (unlocked) and audioAsset to expired (LOCKED).
	past := time.Now().Add(-2 * time.Hour)
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", imgAsset.ID).Update("expires_at", &past).Error)
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", audioAsset.ID).Updates(map[string]any{
		"expires_at": &past,
		"locked":     true,
	}).Error)

	// Fetch storage key before cleanup to verify blob deletion too.
	var beforeRow WorkspaceAsset
	require.NoError(t, db.First(&beforeRow, "id = ?", imgAsset.ID).Error)

	deleted, err := CleanupExpiredAssets(context.Background(), db, blobStore, time.Now(), 50)
	require.NoError(t, err)
	assert.Equal(t, int64(1), deleted)

	// Expired unlocked image is gone from BOTH DB and BlobStore.
	var count int64
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", imgAsset.ID).Count(&count).Error)
	assert.Equal(t, int64(0), count)
	_, statErr := blobStore.Stat(context.Background(), beforeRow.StorageKey)
	assert.ErrorIs(t, statErr, ErrBlobNotFound)

	// Locked audio asset & permanent text asset MUST survive cleanup!
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", audioAsset.ID).Count(&count).Error)
	assert.Equal(t, int64(1), count)
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", textAsset.ID).Count(&count).Error)
	assert.Equal(t, int64(1), count)

	// RegisterAssetCleanupTask registers safely without panic.
	RegisterAssetCleanupTask()
}

func TestAssetReferencesBatchDeleteAndQRUploadW35W53(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	blobStore, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "w35-w53-blobs"))
	require.NoError(t, err)
	prevStore := DefaultBlobStore()
	SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { SetDefaultBlobStore(prevStore) })

	alice := model.User{Id: 311, Username: "alice_qr", AffCode: "aff_alice_qr", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	bob := model.User{Id: 312, Username: "bob_qr", AffCode: "aff_bob_qr", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&alice).Error)
	require.NoError(t, db.Create(&bob).Error)

	aliceEngine := newTestChatAssetsEngine(alice.Id, alice.Role)
	bobEngine := newTestChatAssetsEngine(bob.Id, bob.Role)
	// Mount unauthenticated QR upload endpoints on a separate router mirroring router/mowan-router.go
	publicEngine := gin.New()
	publicEngine.GET("/api/mowan/workspace/qr-upload/:token", ServeQRUploadPageHandler)
	publicEngine.POST("/api/mowan/workspace/qr-upload/:token", HandleQRUploadSubmit)

	// 1. W-35: Create two assets for Alice and one for Bob; attach Alice's first asset to a chat message.
	a1, err := SaveAssetRecord(context.Background(), db, blobStore, SaveAssetInput{
		UserID:   alice.Id,
		Filename: "hero.png",
		Name:     "Hero Image",
		Data:     makeValidPNGBytes(t),
	})
	require.NoError(t, err)
	a2, err := CreateTextAsset(context.Background(), db, alice.Id, "Prompt Template", "", "Reusable prompt text")
	require.NoError(t, err)
	b1, err := CreateTextAsset(context.Background(), db, bob.Id, "Bob Secret", "", "Owned by Bob")
	require.NoError(t, err)

	require.NoError(t, db.Create(&WorkspaceMessage{
		ID:             "msg_ref_1",
		ConversationID: "conv_ref_1",
		UserID:         alice.Id,
		TurnIndex:      1,
		Role:           "user",
		Status:         "complete",
		Content:        "Use this hero image",
		Attachments: JSONAssetRefSlice{{
			AssetID: a1.ID,
			Kind:    "image",
			Name:    a1.Name,
		}},
	}).Error)

	// Register temporary external counter simulating memory reference
	RegisterAssetReferenceCounter("test:memory_counter", func(ctx context.Context, db *gorm.DB, uid int, ids []string, out map[string]*AssetReferenceSummary) error {
		if s, ok := out[a1.ID]; ok && uid == alice.Id {
			s.Memories += 2
		}
		return nil
	})

	// Single reference check
	refRec := performJSONRequest(t, aliceEngine, http.MethodGet, "/api/mowan/workspace/assets/"+a1.ID+"/references", nil)
	require.Equal(t, http.StatusOK, refRec.Code, refRec.Body.String())
	var singleRef struct {
		Success bool                  `json:"success"`
		Data    AssetReferenceSummary `json:"data"`
	}
	require.NoError(t, common.Unmarshal(refRec.Body.Bytes(), &singleRef))
	assert.Equal(t, int64(1), singleRef.Data.Conversations)
	assert.Equal(t, int64(1), singleRef.Data.Messages)
	assert.Equal(t, int64(2), singleRef.Data.Memories)
	assert.Equal(t, int64(3), singleRef.Data.TotalReferences)

	// Batch reference check ignores Bob's asset ID
	batchRefRec := performJSONRequest(t, aliceEngine, http.MethodPost, "/api/mowan/workspace/assets/references", map[string]any{
		"ids": []string{a1.ID, a2.ID, b1.ID},
	})
	require.Equal(t, http.StatusOK, batchRefRec.Code, batchRefRec.Body.String())
	assert.Contains(t, batchRefRec.Body.String(), a1.ID)
	assert.Contains(t, batchRefRec.Body.String(), a2.ID)
	assert.NotContains(t, batchRefRec.Body.String(), b1.ID)

	// Batch delete deletes only Alice's assets and never touches Bob's
	batchDelRec := performJSONRequest(t, aliceEngine, http.MethodPost, "/api/mowan/workspace/assets/batch-delete", map[string]any{
		"ids": []string{a1.ID, a2.ID, b1.ID},
	})
	require.Equal(t, http.StatusOK, batchDelRec.Code, batchDelRec.Body.String())
	var delResp struct {
		Data struct {
			DeletedIDs   []string `json:"deleted_ids"`
			DeletedCount int      `json:"deleted_count"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(batchDelRec.Body.Bytes(), &delResp))
	assert.Equal(t, 2, delResp.Data.DeletedCount)
	var bobStillExists int64
	require.NoError(t, db.Model(&WorkspaceAsset{}).Where("id = ?", b1.ID).Count(&bobStillExists).Error)
	assert.Equal(t, int64(1), bobStillExists)

	// 2. W-53: 10-minute single-use mobile QR upload channel
	createRec := performJSONRequest(t, aliceEngine, http.MethodPost, "/api/mowan/workspace/assets/qr-sessions", map[string]any{
		"accept_kinds": []string{"image"},
		"max_count":    3,
	})
	require.Equal(t, http.StatusOK, createRec.Code, createRec.Body.String())
	var createResp struct {
		Success bool                    `json:"success"`
		Data    QRSessionCreateResponse `json:"data"`
	}
	require.NoError(t, common.Unmarshal(createRec.Body.Bytes(), &createResp))
	require.True(t, createResp.Success)
	token := createResp.Data.Token
	assert.GreaterOrEqual(t, len(token), 32)
	assert.Equal(t, int64(600), createResp.Data.TTLSeconds)
	assert.Equal(t, []string{"image"}, createResp.Data.AcceptKinds)

	// Bob cannot poll Alice's QR session (403 Forbidden)
	bobPoll := performJSONRequest(t, bobEngine, http.MethodGet, "/api/mowan/workspace/assets/qr-sessions/"+token, nil)
	assert.Equal(t, http.StatusForbidden, bobPoll.Code)

	// Unauthenticated mobile GET returns self-contained HTML upload page
	pageRec := httptest.NewRecorder()
	publicEngine.ServeHTTP(pageRec, httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/qr-upload/"+token, nil))
	require.Equal(t, http.StatusOK, pageRec.Code)
	assert.Contains(t, pageRec.Header().Get("Content-Type"), "text/html")
	assert.Contains(t, pageRec.Body.String(), "手机扫码上传")

	// Reject disallowed file kind (audio on image-only session) AND keep session retryable (pending)
	badKindRec := performMultipartAssetUpload(t, publicEngine, "/api/mowan/workspace/qr-upload/"+token, "voice.wav", "audio/wav", makeValidWAVBytes(), nil)
	assert.Equal(t, http.StatusBadRequest, badKindRec.Code, badKindRec.Body.String())

	// Valid image upload succeeds and saves into Alice's private asset library
	uploadRec := performMultipartAssetUpload(t, publicEngine, "/api/mowan/workspace/qr-upload/"+token, "phone-photo.png", "image/png", makeValidPNGBytes(t), nil)
	require.Equal(t, http.StatusOK, uploadRec.Code, uploadRec.Body.String())
	assert.Contains(t, uploadRec.Body.String(), `"status":"uploaded"`)

	// Second upload attempt on same token MUST be rejected as replay (409 Conflict)
	replayRec := performMultipartAssetUpload(t, publicEngine, "/api/mowan/workspace/qr-upload/"+token, "replay.png", "image/png", makeValidPNGBytes(t), nil)
	assert.Equal(t, http.StatusConflict, replayRec.Code, replayRec.Body.String())

	// Alice polls QR session and receives status=uploaded + signed AssetDTO
	pollRec := performJSONRequest(t, aliceEngine, http.MethodGet, "/api/mowan/workspace/assets/qr-sessions/"+token, nil)
	require.Equal(t, http.StatusOK, pollRec.Code, pollRec.Body.String())
	var pollResp struct {
		Data QRSessionPollResponse `json:"data"`
	}
	require.NoError(t, common.Unmarshal(pollRec.Body.Bytes(), &pollResp))
	assert.Equal(t, QRSessionStatusUploaded, pollResp.Data.Status)
	require.Len(t, pollResp.Data.Assets, 1)
	assert.Equal(t, alice.Id, pollResp.Data.Assets[0].UserID)
	assert.Contains(t, pollResp.Data.Assets[0].URL, "wssig=")

	// Expired session returns 410 Gone on mobile POST & status=expired on desktop poll
	expSession, err := CreateQRUploadSession(context.Background(), db, alice.Id, CreateQRSessionRequest{}, time.Now().Add(-15*time.Minute))
	require.NoError(t, err)
	expUpload := performMultipartAssetUpload(t, publicEngine, "/api/mowan/workspace/qr-upload/"+expSession.Token, "late.png", "image/png", makeValidPNGBytes(t), nil)
	assert.Equal(t, http.StatusGone, expUpload.Code)
	expPoll, err := PollQRUploadSession(context.Background(), db, alice.Id, expSession.Token, time.Now())
	require.NoError(t, err)
	assert.Equal(t, QRSessionStatusExpired, expPoll.Status)
}
