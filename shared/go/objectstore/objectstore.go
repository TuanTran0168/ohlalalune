// Package objectstore keeps files in any store that speaks the S3 protocol.
package objectstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"

	"github.com/TuanTran0168/ohlalalune/shared/go/configuration"
)

var ErrNotFound = errors.New("the object store has no such file or upload")

type Settings struct {
	Endpoint string
	// PublicEndpoint is how a browser reaches the store. Signed addresses are
	// only valid for the host they were made for.
	PublicEndpoint string
	Region         string
	AccessKey      string
	SecretKey      string
}

func ReadSettings(reader *configuration.Reader) Settings {
	endpoint := reader.Required("OBJECT_STORE_ENDPOINT")
	return Settings{
		Endpoint: endpoint, PublicEndpoint: reader.Text("OBJECT_STORE_PUBLIC_ENDPOINT", endpoint), Region: reader.Text("OBJECT_STORE_REGION", "auto"),
		AccessKey: reader.Required("OBJECT_STORE_ACCESS_KEY"), SecretKey: reader.Required("OBJECT_STORE_SECRET_KEY"),
	}
}

// Store works with one bucket.
type Store struct {
	bucket string
	client *s3.Client
	signer *s3.PresignClient
}

func New(settings Settings, bucket string) Store {
	return Store{bucket: bucket, client: newClient(settings, settings.Endpoint), signer: s3.NewPresignClient(newClient(settings, settings.PublicEndpoint))}
}

func newClient(settings Settings, endpoint string) *s3.Client {
	return s3.New(s3.Options{
		BaseEndpoint: aws.String(endpoint), Region: settings.Region, UsePathStyle: true,
		Credentials: credentials.NewStaticCredentialsProvider(settings.AccessKey, settings.SecretKey, ""),
		// The newer checksums are unknown to most stores that are not Amazon's.
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
	})
}

func (store Store) EnsureBucket(ctx context.Context) error {
	_, err := store.client.CreateBucket(ctx, &s3.CreateBucketInput{Bucket: &store.bucket})
	if hasCode(err, "BucketAlreadyOwnedByYou", "BucketAlreadyExists") {
		return nil
	}
	return err
}

// Fetch copies a file to the local disk and refuses one that is larger than allowed.
func (store Store) Fetch(ctx context.Context, key, path string, maximumBytes int64) error {
	object, err := store.client.GetObject(ctx, &s3.GetObjectInput{Bucket: &store.bucket, Key: &key})
	if err != nil {
		return translate(err)
	}
	defer func() { _ = object.Body.Close() }()
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	written, err := io.Copy(file, io.LimitReader(object.Body, maximumBytes+1))
	if err := errors.Join(err, file.Close()); err != nil {
		return err
	}
	if written > maximumBytes {
		return fmt.Errorf("%s has more than %d bytes", key, maximumBytes)
	}
	return nil
}

// File says what a stored file is to a browser.
type File struct {
	ContentType  string
	CacheControl string
}

func (store Store) Put(ctx context.Context, key, path string, about File) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	_, err = store.client.PutObject(ctx, &s3.PutObjectInput{Bucket: &store.bucket, Key: &key, ContentType: &about.ContentType, CacheControl: &about.CacheControl, Body: file})
	return err
}

// Delete has nothing to do when the file is gone already.
func (store Store) Delete(ctx context.Context, key string) error {
	_, err := store.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &store.bucket, Key: &key})
	if err = translate(err); errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

func (store Store) Size(ctx context.Context, key string) (int64, error) {
	head, err := store.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &store.bucket, Key: &key})
	if err != nil {
		return 0, translate(err)
	}
	return aws.ToInt64(head.ContentLength), nil
}

func (store Store) BeginUpload(ctx context.Context, key string) (uploadID string, err error) {
	upload, err := store.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{Bucket: &store.bucket, Key: &key})
	if err != nil {
		return "", err
	}
	return aws.ToString(upload.UploadId), nil
}

// SignPart returns an address to which exactly this many bytes can be sent.
func (store Store) SignPart(ctx context.Context, key, uploadID string, number int32, bytes int64, lifetime time.Duration) (string, error) {
	signed, err := store.signer.PresignUploadPart(ctx, &s3.UploadPartInput{
		Bucket: &store.bucket, Key: &key, UploadId: &uploadID, PartNumber: &number, ContentLength: &bytes,
	}, s3.WithPresignExpires(lifetime))
	if err != nil {
		return "", err
	}
	return signed.URL, nil
}

type Part struct {
	Number int32
	Bytes  int64
	tag    *string
}

func (store Store) ListParts(ctx context.Context, key, uploadID string) ([]Part, error) {
	parts := []Part{}
	pages := s3.NewListPartsPaginator(store.client, &s3.ListPartsInput{Bucket: &store.bucket, Key: &key, UploadId: &uploadID})
	for pages.HasMorePages() {
		page, err := pages.NextPage(ctx)
		if err != nil {
			return nil, translate(err)
		}
		for _, part := range page.Parts {
			parts = append(parts, Part{Number: aws.ToInt32(part.PartNumber), Bytes: aws.ToInt64(part.Size), tag: part.ETag})
		}
	}
	return parts, nil
}

// FinishUpload puts the parts, as ListParts returned them, together.
func (store Store) FinishUpload(ctx context.Context, key, uploadID string, parts []Part) error {
	completed := make([]types.CompletedPart, len(parts))
	for index, part := range parts {
		completed[index] = types.CompletedPart{PartNumber: aws.Int32(part.Number), ETag: part.tag}
	}
	_, err := store.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{
		Bucket: &store.bucket, Key: &key, UploadId: &uploadID, MultipartUpload: &types.CompletedMultipartUpload{Parts: completed},
	})
	return translate(err)
}

func (store Store) AbortUpload(ctx context.Context, key, uploadID string) error {
	_, err := store.client.AbortMultipartUpload(ctx, &s3.AbortMultipartUploadInput{Bucket: &store.bucket, Key: &key, UploadId: &uploadID})
	if err = translate(err); errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

// DeleteAll deletes every file whose name begins like this.
func (store Store) DeleteAll(ctx context.Context, prefix string) error {
	pages := s3.NewListObjectsV2Paginator(store.client, &s3.ListObjectsV2Input{Bucket: &store.bucket, Prefix: &prefix})
	for pages.HasMorePages() {
		page, err := pages.NextPage(ctx)
		if err != nil {
			return err
		}
		for _, object := range page.Contents {
			if err := store.Delete(ctx, aws.ToString(object.Key)); err != nil {
				return err
			}
		}
	}
	return nil
}

func translate(err error) error {
	if hasCode(err, "NoSuchBucket") {
		return err // a mistake in the configuration says nothing about the file
	}
	var response interface{ HTTPStatusCode() int }
	if hasCode(err, "NoSuchKey", "NoSuchUpload", "NotFound") || errors.As(err, &response) && response.HTTPStatusCode() == http.StatusNotFound {
		return fmt.Errorf("%w: %w", ErrNotFound, err)
	}
	return err
}

func hasCode(err error, codes ...string) bool {
	var problem smithy.APIError
	if !errors.As(err, &problem) {
		return false
	}
	for _, code := range codes {
		if problem.ErrorCode() == code {
			return true
		}
	}
	return false
}
