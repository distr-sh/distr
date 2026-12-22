package registry

import (
	"context"

	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/registry/name"
	"github.com/opencontainers/go-digest"
)

// BlobOwnership tracks which organizations have stored a blob. Blobs are stored once per digest for all
// organizations, so knowing a digest must not be enough to read one.
type BlobOwnership interface {
	// ClaimBlob records that the organization of repo has stored the blob, whose content has been verified.
	ClaimBlob(ctx context.Context, repo string, h digest.Digest) error
	// RequiresUpstreamFetch reports whether repo is a pull-through artifact whose organization has not stored the
	// blob yet, which therefore has to come from the upstream rather than from storage.
	RequiresUpstreamFetch(ctx context.Context, repo string, h digest.Digest) (bool, error)
}

type dbBlobOwnership struct{}

func (dbBlobOwnership) ClaimBlob(ctx context.Context, repo string, h digest.Digest) error {
	if n, err := name.Parse(repo); err != nil {
		return err
	} else {
		return db.CreateOrganizationArtifactBlob(ctx, n.OrgName, h.String())
	}
}

func (dbBlobOwnership) RequiresUpstreamFetch(ctx context.Context, repo string, h digest.Digest) (bool, error) {
	if n, err := name.Parse(repo); err != nil {
		return false, err
	} else {
		return db.IsUnfetchedPullThroughBlob(ctx, n.OrgName, n.ArtifactName, h.String())
	}
}
