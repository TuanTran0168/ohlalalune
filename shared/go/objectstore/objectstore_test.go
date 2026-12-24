package objectstore

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

const smallestPart = 5 << 20 // what the protocol allows for all parts but the last

func testStore(t *testing.T) Store {
	t.Helper()
	endpoint := os.Getenv("TEST_OBJECT_STORE_ENDPOINT")
	if endpoint == "" {
		t.Skip("TEST_OBJECT_STORE_ENDPOINT is not set")
	}
	store := New(Settings{
		Endpoint: endpoint, PublicEndpoint: endpoint, Region: "auto",
		AccessKey: os.Getenv("TEST_OBJECT_STORE_ACCESS_KEY"), SecretKey: os.Getenv("TEST_OBJECT_STORE_SECRET_KEY"),
	}, "ohlalalune-test")
	for range 2 { // every new version calls it again
		if err := store.EnsureBucket(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	return store
}

func send(t *testing.T, address string, body []byte) int {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodPut, address, bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	_, _ = io.Copy(io.Discard, response.Body)
	return response.StatusCode
}

func TestAFileArrivesInParts(t *testing.T) {
	store, key := testStore(t), "parts-"+time.Now().Format(time.RFC3339Nano)
	uploadID, err := store.BeginUpload(t.Context(), key)
	if err != nil {
		t.Fatal(err)
	}
	pieces := [][]byte{bytes.Repeat([]byte("a"), smallestPart), []byte("the end")}
	for index := len(pieces) - 1; index >= 0; index-- { // in any order
		address, err := store.SignPart(t.Context(), key, uploadID, int32(index+1), int64(len(pieces[index])), time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if status := send(t, address, append(pieces[index], 'x')); status < http.StatusBadRequest {
			t.Errorf("a part that is too large was accepted: %d", status)
		}
		if status := send(t, address, pieces[index]); status != http.StatusOK {
			t.Fatalf("part %d: %d", index+1, status)
		}
	}
	parts, err := store.ListParts(t.Context(), key, uploadID)
	if err != nil || len(parts) != 2 || parts[0].Bytes != smallestPart || parts[1].Number != 2 {
		t.Fatalf("%+v, %v", parts, err)
	}
	if err := store.FinishUpload(t.Context(), key, uploadID, parts); err != nil {
		t.Fatal(err)
	}
	if _, err := store.ListParts(t.Context(), key, uploadID); !errors.Is(err, ErrNotFound) {
		t.Errorf("a finished upload: %v", err)
	}
	whole := int64(len(pieces[0]) + len(pieces[1]))
	if size, err := store.Size(t.Context(), key); err != nil || size != whole {
		t.Errorf("%d bytes, %v", size, err)
	}
	path := filepath.Join(t.TempDir(), "file")
	if err := store.Fetch(t.Context(), key, path, whole-1); err == nil {
		t.Error("a file that is too large was fetched")
	}
	if err := store.Fetch(t.Context(), key, path, whole); err != nil {
		t.Error(err)
	}
	for range 2 {
		if err := store.Delete(t.Context(), key); err != nil {
			t.Error(err)
		}
	}
	if err := store.Fetch(t.Context(), key, path, whole); !errors.Is(err, ErrNotFound) {
		t.Errorf("a deleted file: %v", err)
	}
}

func TestAnUploadCanBeGivenUp(t *testing.T) {
	store := testStore(t)
	uploadID, err := store.BeginUpload(t.Context(), "given-up")
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := store.AbortUpload(t.Context(), "given-up", uploadID); err != nil {
			t.Error(err)
		}
	}
}

func TestFilesOfOneNameAreDeletedTogether(t *testing.T) {
	store, name := testStore(t), "family-"+time.Now().Format(time.RFC3339Nano)
	path := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{name + "-a.mp4", name + "-a.json", name + "-b.mp4"} {
		if err := store.Put(t.Context(), key, path, File{}); err != nil {
			t.Fatal(err)
		}
	}
	for range 2 { // nothing is left the second time
		if err := store.DeleteAll(t.Context(), name+"-a"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := store.Size(t.Context(), name+"-a.mp4"); !errors.Is(err, ErrNotFound) {
		t.Errorf("it is still there: %v", err)
	}
	if _, err := store.Size(t.Context(), name+"-b.mp4"); err != nil {
		t.Errorf("another file is gone: %v", err)
	}
}

func TestAWrongBucketSaysNothingAboutTheFile(t *testing.T) {
	store := testStore(t)
	store.bucket = "ohlalalune-no-such-bucket"
	if err := store.Fetch(t.Context(), "song", filepath.Join(t.TempDir(), "song"), 1); err == nil || errors.Is(err, ErrNotFound) {
		t.Errorf("got %v", err)
	}
}
