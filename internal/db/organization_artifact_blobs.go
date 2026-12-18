package db

import (
	"context"
	"fmt"
	"time"

	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// CreateOrganizationArtifactBlob records that the organization has stored the blob. Only call it once the content
// has been verified against the digest, since the record is what lets the organization read the blob that every
// organization shares.
func CreateOrganizationArtifactBlob(ctx context.Context, orgSlug, blobDigest string) error {
	db := internalctx.GetDb(ctx)
	if _, err := db.Exec(ctx, `
		INSERT INTO OrganizationArtifactBlob (organization_id, artifact_blob_digest)
		SELECT o.id, @blobDigest
		FROM Organization o
		WHERE o.slug = @orgSlug
		ON CONFLICT (organization_id, artifact_blob_digest) DO UPDATE SET claimed_at = now()`,
		pgx.NamedArgs{"orgSlug": orgSlug, "blobDigest": blobDigest},
	); err != nil {
		return fmt.Errorf("could not insert OrganizationArtifactBlob: %w", err)
	}
	return nil
}

// IsUnfetchedPullThroughBlob reports whether the named artifact is a pull-through artifact whose organization has
// not stored the blob yet. Such a blob has to come from the upstream even if another organization has stored it,
// since the sync records whatever the upstream lists.
func IsUnfetchedPullThroughBlob(ctx context.Context, orgSlug, artifactName, blobDigest string) (bool, error) {
	db := internalctx.GetDb(ctx)
	var unfetched bool
	err := db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM Artifact a
			JOIN Organization o ON o.id = a.organization_id
			WHERE o.slug = @orgSlug AND a.name = @name AND a.upstream_url IS NOT NULL
				AND NOT EXISTS (
					SELECT 1
					FROM OrganizationArtifactBlob oab
					WHERE oab.organization_id = a.organization_id AND oab.artifact_blob_digest = @blobDigest
				)
		)`,
		pgx.NamedArgs{"orgSlug": orgSlug, "name": artifactName, "blobDigest": blobDigest},
	).Scan(&unfetched)
	if err != nil {
		return false, fmt.Errorf("could not check pull-through blob: %w", err)
	}
	return unfetched, nil
}

// ClaimOrganizationArtifactBlobs renews the claim of the organization on the given blobs and returns those it has
// not stored. Renewing rather than reading the claims makes DeleteUnreferencedOrganizationArtifactBlobs skip them
// when it runs concurrently, which would otherwise release a claim the caller is about to reference.
func ClaimOrganizationArtifactBlobs(ctx context.Context, orgID uuid.UUID, blobDigests []string) ([]string, error) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(ctx, `
		WITH claimed AS (
			UPDATE OrganizationArtifactBlob oab
			SET claimed_at = now()
			WHERE oab.organization_id = @orgId AND oab.artifact_blob_digest = any(@blobDigests::TEXT[])
			RETURNING oab.artifact_blob_digest
		)
		SELECT DISTINCT d.digest
		FROM unnest(@blobDigests::TEXT[]) AS d(digest)
		WHERE NOT EXISTS (SELECT 1 FROM claimed c WHERE c.artifact_blob_digest = d.digest)
		ORDER BY d.digest`,
		pgx.NamedArgs{"orgId": orgID, "blobDigests": blobDigests},
	)
	if err != nil {
		return nil, fmt.Errorf("could not claim OrganizationArtifactBlobs: %w", err)
	}
	result, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("could not collect unclaimed OrganizationArtifactBlobs: %w", err)
	}
	return result, nil
}

// DeleteUnreferencedOrganizationArtifactBlobs deletes the claims renewed before the cutoff whose blob no version
// of the organization has as a part, so that the blob cleanup can remove the blob once no organization keeps it.
// A claim renewed by a concurrent transaction is rechecked against the cutoff once that transaction commits.
func DeleteUnreferencedOrganizationArtifactBlobs(ctx context.Context, cutoff time.Time) (int64, error) {
	db := internalctx.GetDb(ctx)
	cmd, err := db.Exec(ctx, `
		DELETE FROM OrganizationArtifactBlob oab
		WHERE oab.claimed_at < @cutoff
			AND NOT EXISTS (
				SELECT 1
				FROM ArtifactVersionPart avp
				JOIN ArtifactVersion av ON av.id = avp.artifact_version_id
				JOIN Artifact a ON a.id = av.artifact_id
				WHERE a.organization_id = oab.organization_id AND avp.artifact_blob_digest = oab.artifact_blob_digest
			)`,
		pgx.NamedArgs{"cutoff": cutoff.UTC()},
	)
	if err != nil {
		return 0, fmt.Errorf("could not delete unreferenced OrganizationArtifactBlobs: %w", err)
	}
	return cmd.RowsAffected(), nil
}
