package registry

import (
	"testing"

	. "github.com/onsi/gomega"
	imgspecv1 "github.com/opencontainers/image-spec/specs-go/v1"
	"go.podman.io/image/v5/manifest"
	"go.podman.io/image/v5/types"
)

func TestIsForeignLayer(t *testing.T) {
	RegisterTestingT(t)
	layer := func(mediaType string, urls ...string) manifest.LayerInfo {
		return manifest.LayerInfo{BlobInfo: types.BlobInfo{MediaType: mediaType, URLs: urls}}
	}

	Expect(isForeignLayer(layer(manifest.DockerV2Schema2ForeignLayerMediaTypeGzip, "https://example.com/l"))).
		To(BeTrue())
	Expect(isForeignLayer(layer(manifest.DockerV2Schema2ForeignLayerMediaTypeGzip))).To(BeFalse())
	Expect(isForeignLayer(layer(imgspecv1.MediaTypeImageLayerGzip, "https://example.com/l"))).To(BeFalse())
}
