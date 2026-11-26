package docproc

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const (
	defaultSidecarTimeout  = 60 * time.Second
	defaultHealthProbeTime = 3 * time.Second
	defaultHealthCacheTTL  = 15 * time.Second
	maxSidecarResponseSize = 128 * 1024 * 1024 // 128 MiB
)

type sidecarUnavailableError struct {
	err error
}

func (e *sidecarUnavailableError) Error() string {
	if e == nil || e.err == nil {
		return "docmedia sidecar unavailable"
	}
	return e.err.Error()
}

func (e *sidecarUnavailableError) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.err
}

func isSidecarUnavailable(err error) bool {
	var target *sidecarUnavailableError
	return errors.As(err, &target)
}

type SidecarHealthPayload struct {
	Status       string            `json:"status"`
	Capabilities []string          `json:"capabilities"`
	Versions     map[string]string `json:"versions"`
}

type SidecarClient struct {
	BaseURL      string
	Token        string
	HTTPClient   *http.Client
	HealthClient *http.Client
	HealthTTL    time.Duration

	mu              sync.RWMutex
	lastCheckedAt   time.Time
	lastOnline      bool
	lastCaps        []string
	lastVersions    map[string]string
	hasCachedHealth bool
}

func NewSidecarClient(baseURL, token string, timeout time.Duration) *SidecarClient {
	if timeout <= 0 {
		timeout = defaultSidecarTimeout
	}
	cleaned := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	return &SidecarClient{
		BaseURL:      cleaned,
		Token:        strings.TrimSpace(token),
		HTTPClient:   &http.Client{Timeout: timeout},
		HealthClient: &http.Client{Timeout: defaultHealthProbeTime},
		HealthTTL:    defaultHealthCacheTTL,
	}
}

func NewSidecarClientFromEnv() *SidecarClient {
	baseURL := strings.TrimSpace(os.Getenv("DOCMEDIA_SIDECAR_URL"))
	token := strings.TrimSpace(os.Getenv("DOCMEDIA_SIDECAR_TOKEN"))
	timeout := defaultSidecarTimeout
	if rawSec := strings.TrimSpace(os.Getenv("DOCMEDIA_SIDECAR_TIMEOUT_SEC")); rawSec != "" {
		if sec, err := strconv.Atoi(rawSec); err == nil && sec >= 5 && sec <= 600 {
			timeout = time.Duration(sec) * time.Second
		}
	}
	return NewSidecarClient(baseURL, token, timeout)
}

func (c *SidecarClient) Configured() bool {
	return c != nil && strings.TrimSpace(c.BaseURL) != ""
}

func (c *SidecarClient) markUnhealthy() {
	if c == nil {
		return
	}
	c.mu.Lock()
	c.lastCheckedAt = time.Now()
	c.lastOnline = false
	c.hasCachedHealth = true
	c.mu.Unlock()
}

func (c *SidecarClient) CheckHealth(ctx context.Context, forceRefresh bool) (bool, []string, map[string]string) {
	if !c.Configured() {
		return false, nil, nil
	}
	ttl := c.HealthTTL
	if ttl <= 0 {
		ttl = defaultHealthCacheTTL
	}
	if !forceRefresh {
		c.mu.RLock()
		if c.hasCachedHealth && time.Since(c.lastCheckedAt) < ttl {
			online := c.lastOnline
			caps := append([]string(nil), c.lastCaps...)
			vers := make(map[string]string, len(c.lastVersions))
			for k, v := range c.lastVersions {
				vers[k] = v
			}
			c.mu.RUnlock()
			return online, caps, vers
		}
		c.mu.RUnlock()
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+"/health", nil)
	if err != nil {
		c.markUnhealthy()
		return false, nil, nil
	}
	client := c.HealthClient
	if client == nil {
		client = &http.Client{Timeout: defaultHealthProbeTime}
	}
	resp, err := client.Do(req)
	if err != nil {
		c.markUnhealthy()
		return false, nil, nil
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil || resp.StatusCode != http.StatusOK {
		c.markUnhealthy()
		return false, nil, nil
	}
	var payload SidecarHealthPayload
	if err := common.Unmarshal(body, &payload); err != nil || payload.Status != "ok" {
		c.markUnhealthy()
		return false, nil, nil
	}

	c.mu.Lock()
	c.lastCheckedAt = time.Now()
	c.lastOnline = true
	c.lastCaps = append([]string(nil), payload.Capabilities...)
	c.lastVersions = make(map[string]string, len(payload.Versions))
	for k, v := range payload.Versions {
		c.lastVersions[k] = v
	}
	c.hasCachedHealth = true
	c.mu.Unlock()

	return true, payload.Capabilities, payload.Versions
}

func (c *SidecarClient) applyAuth(req *http.Request) {
	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}
}

func (c *SidecarClient) ParseDocument(ctx context.Context, filename string, data []byte, opts ParseOptions) (*ParsedDocument, error) {
	if !c.Configured() {
		return nil, &sidecarUnavailableError{err: ErrSidecarRequired}
	}

	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		return nil, err
	}
	if _, err := part.Write(data); err != nil {
		return nil, err
	}
	if opts.RenderScanned {
		_ = writer.WriteField("render_scanned", "true")
	}
	if opts.MaxPages > 0 {
		_ = writer.WriteField("max_pages", strconv.Itoa(opts.MaxPages))
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/v1/parse/document", &buf)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	c.applyAuth(req)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: err}
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxSidecarResponseSize))
	if err != nil {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: err}
	}
	if resp.StatusCode >= 500 {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: fmt.Errorf("sidecar HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))}
	}
	if resp.StatusCode != http.StatusOK {
		return nil, msgf("Document parsing rejected by sidecar: %s", extractSidecarErrorDetail(body, resp.StatusCode))
	}

	var parsed ParsedDocument
	if err := common.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("decode sidecar parse response: %w", err)
	}
	if parsed.EngineUsed == "" {
		parsed.EngineUsed = EngineSidecar
	}
	if parsed.Pages == nil {
		parsed.Pages = []ParsedPage{}
	}
	if parsed.Outline == nil {
		parsed.Outline = []OutlineItem{}
	}
	if parsed.Tables == nil {
		parsed.Tables = []TableData{}
	}
	if parsed.ScannedPages == nil {
		parsed.ScannedPages = []int{}
	}
	return &parsed, nil
}

func (c *SidecarClient) GeneratePPTX(ctx context.Context, reqSpec GenerateDocRequest) ([]byte, error) {
	payload := map[string]any{
		"title":            reqSpec.Title,
		"subtitle":         reqSpec.Subtitle,
		"theme_preset":     defaultStr(reqSpec.ThemePreset, "corporate"),
		"primary_color":    emptyToNil(reqSpec.PrimaryColor),
		"accent_color":     emptyToNil(reqSpec.AccentColor),
		"background_color": emptyToNil(reqSpec.BackgroundColor),
		"template_base64":  emptyToNil(reqSpec.TemplateBase64),
		"slides":           normalizeSlidesForSidecar(reqSpec.Slides),
	}
	return c.postJSONForBinary(ctx, "/v1/generate/pptx", payload)
}

func (c *SidecarClient) GenerateDOCX(ctx context.Context, reqSpec GenerateDocRequest) ([]byte, error) {
	tplCtx := reqSpec.TemplateContext
	if tplCtx == nil {
		tplCtx = map[string]any{}
	}
	payload := map[string]any{
		"title":            reqSpec.Title,
		"subtitle":         reqSpec.Subtitle,
		"author":           reqSpec.Author,
		"style_preset":     defaultStr(reqSpec.StylePreset, "standard"),
		"sections":         normalizeSectionsForSidecar(reqSpec.Sections),
		"template_base64":  emptyToNil(reqSpec.TemplateBase64),
		"template_context": tplCtx,
	}
	return c.postJSONForBinary(ctx, "/v1/generate/docx", payload)
}

func normalizeTableForSidecar(tbl *TableSpec) *TableSpec {
	if tbl == nil {
		return nil
	}
	headers := make([]string, len(tbl.Headers))
	copy(headers, tbl.Headers)
	rows := make([][]string, len(tbl.Rows))
	for i, row := range tbl.Rows {
		if row == nil {
			rows[i] = []string{}
			continue
		}
		cloned := make([]string, len(row))
		copy(cloned, row)
		rows[i] = cloned
	}
	return &TableSpec{
		Headers: headers,
		Rows:    rows,
	}
}

func normalizeSlidesForSidecar(slides []PptxSlideSpec) []PptxSlideSpec {
	out := make([]PptxSlideSpec, len(slides))
	for i, s := range slides {
		s.Bullets = nonNilStrings(s.Bullets)
		s.Paragraphs = nonNilStrings(s.Paragraphs)
		s.Table = normalizeTableForSidecar(s.Table)
		if strings.TrimSpace(s.Layout) == "" {
			s.Layout = "content"
		}
		out[i] = s
	}
	return out
}

func normalizeSectionsForSidecar(sections []DocxSectionSpec) []DocxSectionSpec {
	out := make([]DocxSectionSpec, len(sections))
	for i, sec := range sections {
		if sec.Level <= 0 {
			sec.Level = 1
		} else if sec.Level > 4 {
			sec.Level = 4
		}
		sec.Paragraphs = nonNilStrings(sec.Paragraphs)
		sec.Bullets = nonNilStrings(sec.Bullets)
		sec.Table = normalizeTableForSidecar(sec.Table)
		out[i] = sec
	}
	return out
}

func nonNilStrings(in []string) []string {
	if len(in) == 0 {
		return []string{}
	}
	out := make([]string, len(in))
	copy(out, in)
	return out
}

func (c *SidecarClient) postJSONForBinary(ctx context.Context, endpoint string, payload any) ([]byte, error) {
	if !c.Configured() {
		return nil, &sidecarUnavailableError{err: ErrSidecarRequired}
	}
	encoded, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+endpoint, bytes.NewReader(encoded))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	c.applyAuth(req)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: err}
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxSidecarResponseSize))
	if err != nil {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: err}
	}
	if resp.StatusCode >= 500 {
		c.markUnhealthy()
		return nil, &sidecarUnavailableError{err: fmt.Errorf("sidecar HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))}
	}
	if resp.StatusCode != http.StatusOK {
		return nil, msgf("Document generation failed: %s", extractSidecarErrorDetail(body, resp.StatusCode))
	}
	return body, nil
}

func extractSidecarErrorDetail(body []byte, status int) string {
	var envelope struct {
		Detail common.RawMessage `json:"detail"`
	}
	if common.Unmarshal(body, &envelope) == nil && len(bytes.TrimSpace(envelope.Detail)) > 0 {
		var strDetail string
		if common.Unmarshal(envelope.Detail, &strDetail) == nil && strings.TrimSpace(strDetail) != "" {
			return strings.TrimSpace(strDetail)
		}
		var validationErrs []struct {
			Loc []any  `json:"loc"`
			Msg string `json:"msg"`
		}
		if common.Unmarshal(envelope.Detail, &validationErrs) == nil && len(validationErrs) > 0 {
			parts := make([]string, 0, len(validationErrs))
			for _, item := range validationErrs {
				msg := strings.TrimSpace(item.Msg)
				if msg == "" {
					continue
				}
				if len(item.Loc) > 0 {
					locParts := make([]string, 0, len(item.Loc))
					for _, seg := range item.Loc {
						locParts = append(locParts, fmt.Sprint(seg))
					}
					parts = append(parts, fmt.Sprintf("%s: %s", strings.Join(locParts, "."), msg))
				} else {
					parts = append(parts, msg)
				}
			}
			if len(parts) > 0 {
				return strings.Join(parts, "; ")
			}
		}
		if raw := strings.TrimSpace(string(envelope.Detail)); raw != "" && raw != "null" {
			return raw
		}
	}
	return fmt.Sprintf("HTTP %d", status)
}

func defaultStr(v, fallback string) string {
	if strings.TrimSpace(v) == "" {
		return fallback
	}
	return strings.TrimSpace(v)
}

func emptyToNil(v string) any {
	trimmed := strings.TrimSpace(v)
	if trimmed == "" {
		return nil
	}
	return trimmed
}
