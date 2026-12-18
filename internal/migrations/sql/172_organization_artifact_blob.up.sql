CREATE TABLE OrganizationArtifactBlob (
  organization_id UUID NOT NULL REFERENCES Organization (id) ON DELETE CASCADE,
  artifact_blob_digest TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, artifact_blob_digest)
);

-- Manifests, including the children of an index, are stored in ArtifactVersion rather than as blobs and are left out.
-- The sync records whatever the upstream of a pull-through artifact lists without fetching it, and a pull only proves
-- that the manifest was fetched. A blob of a pull-through version is therefore only trusted if it was pulled and no
-- other organization references it, so that what is stored under its digest can only have come from the upstream.
-- The first pull of any other one fetches and verifies it.
WITH stored_versions AS (
  SELECT av.id, av.artifact_id, a.organization_id, a.upstream_url IS NOT NULL AS is_pull_through
  FROM ArtifactVersion av
  JOIN Artifact a ON a.id = av.artifact_id
  WHERE a.upstream_url IS NULL
    OR EXISTS (SELECT 1 FROM ArtifactVersionPull p WHERE p.artifact_version_id = av.id)
),
stored_blobs AS (
  SELECT DISTINCT sv.organization_id, sv.is_pull_through, avp.artifact_blob_digest AS digest
  FROM stored_versions sv
  JOIN ArtifactVersionPart avp ON avp.artifact_version_id = sv.id
  WHERE NOT EXISTS (
    SELECT 1
    FROM ArtifactVersion child
    WHERE child.artifact_id = sv.artifact_id AND child.manifest_blob_digest = avp.artifact_blob_digest
  )
)
INSERT INTO OrganizationArtifactBlob (organization_id, artifact_blob_digest)
SELECT DISTINCT sb.organization_id, sb.digest
FROM stored_blobs sb
WHERE NOT sb.is_pull_through
  OR (
    NOT EXISTS (
      SELECT 1
      FROM ArtifactVersionPart avp
      JOIN ArtifactVersion av ON av.id = avp.artifact_version_id
      JOIN Artifact a ON a.id = av.artifact_id
      WHERE avp.artifact_blob_digest = sb.digest AND a.organization_id <> sb.organization_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM ArtifactVersion av
      JOIN Artifact a ON a.id = av.artifact_id
      WHERE av.manifest_blob_digest = sb.digest AND a.organization_id <> sb.organization_id
    )
  );
