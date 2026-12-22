package registry

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"testing/iotest"
	"time"

	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/registry/blob"
	"github.com/distr-sh/distr/internal/registry/blob/inmemory"
	. "github.com/onsi/gomega"
	"github.com/opencontainers/go-digest"
	"go.uber.org/zap"
)

type fakeUpstream struct{ content io.Reader }

func (f *fakeUpstream) OpenBlob(context.Context, string, digest.Digest) (int64, io.ReadCloser, error) {
	return 0, io.NopCloser(f.content), nil
}

func readBlob(store blob.BlobHandler, h digest.Digest) ([]byte, error) {
	rc, err := store.Get(context.Background(), "acme/app", h, true)
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(rc)
}

type disconnectedClient struct{ header http.Header }

func (c *disconnectedClient) Header() http.Header       { return c.header }
func (c *disconnectedClient) WriteHeader(int)           {}
func (c *disconnectedClient) Write([]byte) (int, error) { return 0, errors.New("client disconnected") }

// stalledClient keeps the connection open without reading, so every write blocks until the write deadline passes.
type stalledClient struct {
	header   http.Header
	deadline time.Time
}

func (c *stalledClient) Header() http.Header { return c.header }
func (c *stalledClient) WriteHeader(int)     {}

func (c *stalledClient) Write([]byte) (int, error) {
	if c.deadline.IsZero() {
		select {}
	}
	time.Sleep(time.Until(c.deadline))
	return 0, os.ErrDeadlineExceeded
}

func (c *stalledClient) SetWriteDeadline(deadline time.Time) error {
	c.deadline = deadline
	return nil
}

type fakeOwnership struct {
	unfetched bool
	claimed   atomic.Bool
}

func (f *fakeOwnership) ClaimBlob(context.Context, string, digest.Digest) error {
	f.claimed.Store(true)
	return nil
}

func (f *fakeOwnership) RequiresUpstreamFetch(context.Context, string, digest.Digest) (bool, error) {
	return f.unfetched, nil
}

func newUpstreamBlobs(content io.Reader) (*blobs, *fakeOwnership) {
	ownership := &fakeOwnership{}
	return &blobs{
		blobHandler:     inmemory.NewBlobHandler(),
		upstreamFetcher: &fakeUpstream{content: content},
		ownership:       ownership,
	}, ownership
}

func newBlobRequest() *http.Request {
	return httptest.NewRequestWithContext(
		internalctx.WithLogger(context.Background(), zap.NewNop()), http.MethodGet, "/", nil)
}

func serveUpstreamBlob(
	resp http.ResponseWriter,
	content io.Reader,
	h digest.Digest,
) (blob.BlobHandler, *fakeOwnership) {
	b, ownership := newUpstreamBlobs(content)
	Expect(b.serveFromUpstream(resp, newBlobRequest(), "acme/app", h)).To(BeNil())
	return b.blobHandler, ownership
}

func TestServeFromUpstreamStoresBlobAfterClientDisconnected(t *testing.T) {
	RegisterTestingT(t)
	content := bytes.Repeat([]byte("layer"), 100_000)
	h := digest.FromBytes(content)

	store, ownership := serveUpstreamBlob(&disconnectedClient{header: http.Header{}}, bytes.NewReader(content), h)

	Eventually(func() ([]byte, error) { return readBlob(store, h) }).
		WithTimeout(5 * time.Second).Should(Equal(content))
	Eventually(ownership.claimed.Load).Should(BeTrue())
}

func TestGetUnfetchedPullThroughBlobBypassesStorage(t *testing.T) {
	RegisterTestingT(t)
	content := bytes.Repeat([]byte("layer"), 100_000)
	h := digest.FromBytes(content)
	b, ownership := newUpstreamBlobs(bytes.NewReader(content))
	ownership.unfetched = true
	bph := b.blobHandler.(blob.BlobPutHandler)
	Expect(bph.Put(context.Background(), "acme/app", h, "", bytes.NewReader([]byte("stored by another org")))).
		To(Succeed())
	resp := httptest.NewRecorder()

	Expect(b.handleGet(resp, newBlobRequest(), "acme/app", h.String(), "")).To(BeNil())

	Expect(resp.Body.Bytes()).To(Equal(content))
	Eventually(ownership.claimed.Load).WithTimeout(5 * time.Second).Should(BeTrue())
}

func TestServeFromUpstreamStoresBlobForStalledClient(t *testing.T) {
	RegisterTestingT(t)
	timeout := clientWriteTimeout
	clientWriteTimeout = 50 * time.Millisecond
	t.Cleanup(func() { clientWriteTimeout = timeout })
	content := bytes.Repeat([]byte("layer"), 100_000)
	h := digest.FromBytes(content)
	client := &stalledClient{header: http.Header{}}

	store, _ := serveUpstreamBlob(client, bytes.NewReader(content), h)

	Expect(client.deadline.IsZero()).To(BeTrue())
	Eventually(func() ([]byte, error) { return readBlob(store, h) }).
		WithTimeout(5 * time.Second).Should(Equal(content))
}

func TestServeFromUpstreamDoesNotStoreFailedDownload(t *testing.T) {
	RegisterTestingT(t)
	content := bytes.Repeat([]byte("layer"), 100_000)
	h := digest.FromBytes(content)
	failing := io.MultiReader(bytes.NewReader(content[:1000]), iotest.ErrReader(io.ErrUnexpectedEOF))
	resp := httptest.NewRecorder()

	store, ownership := serveUpstreamBlob(resp, failing, h)

	Expect(resp.Body.Bytes()).To(Equal(content[:1000]))
	Consistently(func() error {
		_, err := readBlob(store, h)
		return err
	}).WithTimeout(200 * time.Millisecond).Should(MatchError(blob.ErrNotFound))
	Expect(ownership.claimed.Load()).To(BeFalse())
}
