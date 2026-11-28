package workspace

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	s3manager "github.com/aws/aws-sdk-go-v2/feature/s3/manager"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
)

var (
	ErrBlobNotFound    = errors.New("workspace blob not found")
	ErrInvalidBlobKey  = errors.New("invalid workspace blob key")
	ErrInvalidRangeReq = errors.New("invalid byte range")
)

// BlobMeta holds object metadata stored alongside or inspected from BlobStore.
type BlobMeta struct {
	Key         string
	Size        int64
	ContentType string
	SHA256      string
	ModTime     time.Time
}

// BlobStore provides unified private object storage across LocalFS and S3-compatible backends (A5).
type BlobStore interface {
	Driver() string
	Put(ctx context.Context, key string, r io.Reader, contentType string) (BlobMeta, error)
	// Open returns a seekable stream when supported (LocalFS) or buffered/remote reader,
	// alongside object metadata for HTTP Range serving.
	Open(ctx context.Context, key string) (io.ReadSeekCloser, BlobMeta, error)
	// GetRange reads an inclusive byte range [start, end] (end < 0 means to EOF).
	GetRange(ctx context.Context, key string, start, end int64) (io.ReadCloser, BlobMeta, error)
	Delete(ctx context.Context, key string) error
	Stat(ctx context.Context, key string) (BlobMeta, error)
}

// ValidateBlobKey strictly rejects path traversal, drive letters, backslashes, and control chars.
func ValidateBlobKey(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 480 {
		return "", ErrInvalidBlobKey
	}
	if strings.ContainsAny(trimmed, "\\\x00\r\n:") {
		return "", ErrInvalidBlobKey
	}
	if strings.HasPrefix(trimmed, "/") || strings.HasSuffix(trimmed, "/") {
		return "", ErrInvalidBlobKey
	}
	parts := strings.Split(trimmed, "/")
	for _, seg := range parts {
		if seg == "" || seg == "." || seg == ".." {
			return "", ErrInvalidBlobKey
		}
	}
	cleaned := path.Clean(trimmed)
	if cleaned != trimmed || strings.HasPrefix(cleaned, "..") || strings.HasPrefix(cleaned, "/") {
		return "", ErrInvalidBlobKey
	}
	return cleaned, nil
}

// LocalFSBlobStore stores private workspace blobs on the local filesystem with strict
// root confinement and atomic writes.
type LocalFSBlobStore struct {
	rootDir string
}

func NewLocalFSBlobStore(rootDir string) (*LocalFSBlobStore, error) {
	dir := strings.TrimSpace(rootDir)
	if dir == "" {
		dir = defaultBlobStorageDir()
	}
	absRoot, err := filepath.Abs(dir)
	if err != nil {
		return nil, fmt.Errorf("resolve local blob store root: %w", err)
	}
	if err := os.MkdirAll(absRoot, 0o700); err != nil {
		return nil, fmt.Errorf("create local blob store directory: %w", err)
	}
	return &LocalFSBlobStore{rootDir: absRoot}, nil
}

func defaultBlobStorageDir() string {
	if v := strings.TrimSpace(os.Getenv("WORKSPACE_STORAGE_DIR")); v != "" {
		return v
	}
	if v := strings.TrimSpace(os.Getenv("MOWAN_WORKSPACE_STORAGE_DIR")); v != "" {
		return filepath.Join(v, "blobs")
	}
	return filepath.Join("data", "mowan-workspace-blobs")
}

func (s *LocalFSBlobStore) Driver() string { return "localfs" }

func (s *LocalFSBlobStore) RootDir() string { return s.rootDir }

func (s *LocalFSBlobStore) resolvePath(key string) (string, error) {
	cleanKey, err := ValidateBlobKey(key)
	if err != nil {
		return "", err
	}
	target := filepath.Join(s.rootDir, filepath.FromSlash(cleanKey))
	rel, err := filepath.Rel(s.rootDir, target)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
		return "", ErrInvalidBlobKey
	}
	return target, nil
}

func (s *LocalFSBlobStore) Put(ctx context.Context, key string, r io.Reader, contentType string) (BlobMeta, error) {
	if err := ctx.Err(); err != nil {
		return BlobMeta{}, err
	}
	target, err := s.resolvePath(key)
	if err != nil {
		return BlobMeta{}, err
	}
	dir := filepath.Dir(target)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return BlobMeta{}, fmt.Errorf("create blob parent directory: %w", err)
	}
	tmp, err := os.CreateTemp(dir, ".blob-*.tmp")
	if err != nil {
		return BlobMeta{}, fmt.Errorf("create temp blob file: %w", err)
	}
	tmpName := tmp.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = tmp.Close()
			_ = os.Remove(tmpName)
		}
	}()

	hasher := sha256.New()
	written, err := io.Copy(io.MultiWriter(tmp, hasher), r)
	if err != nil {
		return BlobMeta{}, fmt.Errorf("write blob content: %w", err)
	}
	if err := tmp.Chmod(0o600); err != nil {
		// Chmod may be a no-op on some Windows filesystems; ignore non-fatal errors only if chmod unsupported.
		_ = err
	}
	if err := tmp.Sync(); err != nil {
		return BlobMeta{}, fmt.Errorf("sync blob file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return BlobMeta{}, fmt.Errorf("close blob file: %w", err)
	}
	// On Windows os.Rename fails if destination exists; remove destination first safely.
	_ = os.Remove(target)
	if err := os.Rename(tmpName, target); err != nil {
		return BlobMeta{}, fmt.Errorf("commit blob file: %w", err)
	}
	cleanupTmp = false

	info, statErr := os.Stat(target)
	modTime := time.Now()
	if statErr == nil {
		modTime = info.ModTime()
	}
	return BlobMeta{
		Key:         key,
		Size:        written,
		ContentType: contentType,
		SHA256:      hex.EncodeToString(hasher.Sum(nil)),
		ModTime:     modTime,
	}, nil
}

func (s *LocalFSBlobStore) Open(ctx context.Context, key string) (io.ReadSeekCloser, BlobMeta, error) {
	if err := ctx.Err(); err != nil {
		return nil, BlobMeta{}, err
	}
	target, err := s.resolvePath(key)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	f, err := os.Open(target)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, BlobMeta{}, ErrBlobNotFound
		}
		return nil, BlobMeta{}, err
	}
	info, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, BlobMeta{}, err
	}
	if info.IsDir() {
		_ = f.Close()
		return nil, BlobMeta{}, ErrBlobNotFound
	}
	return f, BlobMeta{
		Key:     key,
		Size:    info.Size(),
		ModTime: info.ModTime(),
	}, nil
}

func (s *LocalFSBlobStore) GetRange(ctx context.Context, key string, start, end int64) (io.ReadCloser, BlobMeta, error) {
	f, meta, err := s.Open(ctx, key)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	if start < 0 || (meta.Size > 0 && start >= meta.Size) {
		_ = f.Close()
		return nil, meta, ErrInvalidRangeReq
	}
	if end < 0 || end >= meta.Size {
		end = meta.Size - 1
	}
	if end < start {
		_ = f.Close()
		return nil, meta, ErrInvalidRangeReq
	}
	if _, err := f.Seek(start, io.SeekStart); err != nil {
		_ = f.Close()
		return nil, meta, err
	}
	length := end - start + 1
	return &limitedReadCloser{r: io.LimitReader(f, length), c: f}, meta, nil
}

func (s *LocalFSBlobStore) Delete(ctx context.Context, key string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	target, err := s.resolvePath(key)
	if err != nil {
		return err
	}
	if err := os.Remove(target); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func (s *LocalFSBlobStore) Stat(ctx context.Context, key string) (BlobMeta, error) {
	if err := ctx.Err(); err != nil {
		return BlobMeta{}, err
	}
	target, err := s.resolvePath(key)
	if err != nil {
		return BlobMeta{}, err
	}
	info, err := os.Stat(target)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return BlobMeta{}, ErrBlobNotFound
		}
		return BlobMeta{}, err
	}
	if info.IsDir() {
		return BlobMeta{}, ErrBlobNotFound
	}
	return BlobMeta{
		Key:     key,
		Size:    info.Size(),
		ModTime: info.ModTime(),
	}, nil
}

type limitedReadCloser struct {
	r io.Reader
	c io.Closer
}

func (l *limitedReadCloser) Read(p []byte) (int, error) { return l.r.Read(p) }
func (l *limitedReadCloser) Close() error               { return l.c.Close() }

// S3BlobConfig configures S3-compatible object storage (AWS S3 / OSS / COS / TOS / MinIO / R2).
type S3BlobConfig struct {
	Bucket         string
	Region         string
	Endpoint       string
	AccessKey      string
	SecretKey      string
	SessionToken   string
	Prefix         string
	ForcePathStyle bool
}

// S3BlobStore implements BlobStore over aws-sdk-go-v2/service/s3 + feature/s3/manager.
type S3BlobStore struct {
	client   *s3.Client
	uploader *s3manager.Uploader
	bucket   string
	prefix   string
}

func NewS3BlobStore(cfg S3BlobConfig) (*S3BlobStore, error) {
	bucket := strings.TrimSpace(cfg.Bucket)
	if bucket == "" {
		return nil, errors.New("S3 bucket is required")
	}
	region := strings.TrimSpace(cfg.Region)
	if region == "" {
		region = "us-east-1"
	}
	awsCfg := aws.Config{
		Region: region,
	}
	if strings.TrimSpace(cfg.AccessKey) != "" || strings.TrimSpace(cfg.SecretKey) != "" {
		awsCfg.Credentials = credentials.NewStaticCredentialsProvider(
			strings.TrimSpace(cfg.AccessKey),
			strings.TrimSpace(cfg.SecretKey),
			strings.TrimSpace(cfg.SessionToken),
		)
	}
	client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		o.UsePathStyle = cfg.ForcePathStyle
		if ep := strings.TrimSpace(cfg.Endpoint); ep != "" {
			o.BaseEndpoint = aws.String(ep)
		}
	})
	uploader := s3manager.NewUploader(client)
	cleanPrefix := strings.Trim(strings.TrimSpace(cfg.Prefix), "/")
	return &S3BlobStore{
		client:   client,
		uploader: uploader,
		bucket:   bucket,
		prefix:   cleanPrefix,
	}, nil
}

func (s *S3BlobStore) Driver() string { return "s3" }

func (s *S3BlobStore) objectKey(key string) (string, error) {
	clean, err := ValidateBlobKey(key)
	if err != nil {
		return "", err
	}
	if s.prefix == "" {
		return clean, nil
	}
	return s.prefix + "/" + clean, nil
}

func isS3NotFound(err error) bool {
	if err == nil {
		return false
	}
	var apiErr smithy.APIError
	if errors.As(err, &apiErr) {
		code := apiErr.ErrorCode()
		return code == "NoSuchKey" || code == "NotFound" || code == "404"
	}
	return false
}

func (s *S3BlobStore) Put(ctx context.Context, key string, r io.Reader, contentType string) (BlobMeta, error) {
	objKey, err := s.objectKey(key)
	if err != nil {
		return BlobMeta{}, err
	}
	hasher := sha256.New()
	counter := &countingWriter{}
	tee := io.TeeReader(r, io.MultiWriter(hasher, counter))
	input := &s3.PutObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
		Body:   tee,
	}
	if strings.TrimSpace(contentType) != "" {
		input.ContentType = aws.String(contentType)
	}
	if _, err := s.uploader.Upload(ctx, input); err != nil {
		return BlobMeta{}, fmt.Errorf("upload S3 blob %s: %w", objKey, err)
	}
	return BlobMeta{
		Key:         key,
		Size:        counter.n,
		ContentType: contentType,
		SHA256:      hex.EncodeToString(hasher.Sum(nil)),
		ModTime:     time.Now(),
	}, nil
}

func (s *S3BlobStore) Open(ctx context.Context, key string) (io.ReadSeekCloser, BlobMeta, error) {
	objKey, err := s.objectKey(key)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	out, err := s.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
	})
	if err != nil {
		if isS3NotFound(err) {
			return nil, BlobMeta{}, ErrBlobNotFound
		}
		return nil, BlobMeta{}, err
	}
	defer out.Body.Close()
	data, err := io.ReadAll(out.Body)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	meta := BlobMeta{
		Key:         key,
		Size:        int64(len(data)),
		ContentType: aws.ToString(out.ContentType),
		ModTime:     aws.ToTime(out.LastModified),
	}
	return &bytesReadSeekCloser{Reader: bytes.NewReader(data)}, meta, nil
}

func (s *S3BlobStore) GetRange(ctx context.Context, key string, start, end int64) (io.ReadCloser, BlobMeta, error) {
	objKey, err := s.objectKey(key)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	meta, err := s.Stat(ctx, key)
	if err != nil {
		return nil, BlobMeta{}, err
	}
	if start < 0 || (meta.Size > 0 && start >= meta.Size) {
		return nil, meta, ErrInvalidRangeReq
	}
	if end < 0 || end >= meta.Size {
		end = meta.Size - 1
	}
	if end < start {
		return nil, meta, ErrInvalidRangeReq
	}
	rangeHeader := fmt.Sprintf("bytes=%d-%d", start, end)
	out, err := s.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
		Range:  aws.String(rangeHeader),
	})
	if err != nil {
		if isS3NotFound(err) {
			return nil, BlobMeta{}, ErrBlobNotFound
		}
		return nil, BlobMeta{}, err
	}
	return out.Body, meta, nil
}

func (s *S3BlobStore) Delete(ctx context.Context, key string) error {
	objKey, err := s.objectKey(key)
	if err != nil {
		return err
	}
	_, err = s.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
	})
	if isS3NotFound(err) {
		return nil
	}
	return err
}

func (s *S3BlobStore) Stat(ctx context.Context, key string) (BlobMeta, error) {
	objKey, err := s.objectKey(key)
	if err != nil {
		return BlobMeta{}, err
	}
	out, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(objKey),
	})
	if err != nil {
		if isS3NotFound(err) {
			return BlobMeta{}, ErrBlobNotFound
		}
		return BlobMeta{}, err
	}
	return BlobMeta{
		Key:         key,
		Size:        aws.ToInt64(out.ContentLength),
		ContentType: aws.ToString(out.ContentType),
		ModTime:     aws.ToTime(out.LastModified),
	}, nil
}

type countingWriter struct {
	n int64
}

func (c *countingWriter) Write(p []byte) (int, error) {
	c.n += int64(len(p))
	return len(p), nil
}

type bytesReadSeekCloser struct {
	*bytes.Reader
}

func (b *bytesReadSeekCloser) Close() error { return nil }

// NewBlobStoreFromEnv constructs either S3BlobStore or LocalFSBlobStore from environment variables.
func NewBlobStoreFromEnv() (BlobStore, error) {
	driver := strings.ToLower(strings.TrimSpace(os.Getenv("WORKSPACE_STORAGE_DRIVER")))
	if driver == "s3" {
		return NewS3BlobStore(S3BlobConfig{
			Bucket:         os.Getenv("WORKSPACE_S3_BUCKET"),
			Region:         os.Getenv("WORKSPACE_S3_REGION"),
			Endpoint:       os.Getenv("WORKSPACE_S3_ENDPOINT"),
			AccessKey:      os.Getenv("WORKSPACE_S3_ACCESS_KEY"),
			SecretKey:      os.Getenv("WORKSPACE_S3_SECRET_KEY"),
			SessionToken:   os.Getenv("WORKSPACE_S3_SESSION_TOKEN"),
			Prefix:         os.Getenv("WORKSPACE_S3_PREFIX"),
			ForcePathStyle: strings.EqualFold(strings.TrimSpace(os.Getenv("WORKSPACE_S3_FORCE_PATH_STYLE")), "true"),
		})
	}
	return NewLocalFSBlobStore(defaultBlobStorageDir())
}

var (
	defaultBlobStoreMu sync.RWMutex
	defaultBlobStore   BlobStore
)

// DefaultBlobStore returns the active workspace BlobStore (lazy-initialized from env).
// Exported extension seam for Wave 2 sibling docmedia-sidecar-and-processing and Wave 3 studios.
func DefaultBlobStore() BlobStore {
	defaultBlobStoreMu.RLock()
	store := defaultBlobStore
	defaultBlobStoreMu.RUnlock()
	if store != nil {
		return store
	}
	defaultBlobStoreMu.Lock()
	defer defaultBlobStoreMu.Unlock()
	if defaultBlobStore != nil {
		return defaultBlobStore
	}
	created, err := NewBlobStoreFromEnv()
	if err != nil {
		// Safe fallback to local directory if S3 env is incomplete.
		fallback, fbErr := NewLocalFSBlobStore(defaultBlobStorageDir())
		if fbErr == nil {
			defaultBlobStore = fallback
			return fallback
		}
		return &LocalFSBlobStore{rootDir: defaultBlobStorageDir()}
	}
	defaultBlobStore = created
	return defaultBlobStore
}

// SetDefaultBlobStore overrides the global BlobStore (used in tests or custom startup wiring).
func SetDefaultBlobStore(store BlobStore) {
	defaultBlobStoreMu.Lock()
	defer defaultBlobStoreMu.Unlock()
	defaultBlobStore = store
}
