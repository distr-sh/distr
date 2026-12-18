CREATE TABLE OrganizationArtifactBlob (
  organization_id UUID NOT NULL REFERENCES Organization (id) ON DELETE CASCADE,
  artifact_blob_digest TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, artifact_blob_digest)
);

-- The blobs of a pull-through version that was never pulled are left out, since the sync records whatever the upstream
-- lists without fetching it. Their first pull fetches and verifies them.
WITH stored_versions AS (
  SELECT av.id, av.manifest_blob_digest, a.organization_id
  FROM ArtifactVersion av
  JOIN Artifact a ON a.id = av.artifact_id
  WHERE a.upstream_url IS NULL
    OR EXISTS (SELECT 1 FROM ArtifactVersionPull p WHERE p.artifact_version_id = av.id)
)
INSERT INTO OrganizationArtifactBlob (organization_id, artifact_blob_digest)
SELECT sv.organization_id, avp.artifact_blob_digest
FROM stored_versions sv
JOIN ArtifactVersionPart avp ON avp.artifact_version_id = sv.id
UNION
SELECT sv.organization_id, sv.manifest_blob_digest
FROM stored_versions sv;
