ALTER TABLE ApplicationVersion
  ADD COLUMN form_configuration_data BYTEA,
  ADD COLUMN form_template_file_data BYTEA,
  ADD CONSTRAINT ApplicationVersion_form_template
    CHECK ((form_configuration_data IS NULL) = (form_template_file_data IS NULL));

CREATE TYPE DEPLOYMENT_CONFIGURATION_MODE AS ENUM ('manual', 'form');

-- form_state is never written, but every encrypted column keeps its plaintext column next to it,
-- which the encryption maintenance commands read.
ALTER TABLE DeploymentRevision
  ADD COLUMN configuration_mode DEPLOYMENT_CONFIGURATION_MODE NOT NULL DEFAULT 'manual',
  ADD COLUMN form_state BYTEA,
  ADD COLUMN form_state_enc BYTEA,
  ADD COLUMN form_application_version_id UUID REFERENCES ApplicationVersion (id),
  ADD CONSTRAINT DeploymentRevision_form_state_encryption
    CHECK (num_nonnulls(form_state, form_state_enc) <= 1),
  ADD CONSTRAINT DeploymentRevision_form_state_version
    CHECK ((num_nonnulls(form_state, form_state_enc) = 1) = (form_application_version_id IS NOT NULL)),
  ADD CONSTRAINT DeploymentRevision_form_mode_state
    CHECK (configuration_mode = 'manual' OR form_application_version_id IS NOT NULL);

CREATE INDEX fk_DeploymentRevision_form_application_version_id ON DeploymentRevision (form_application_version_id)
  WHERE form_application_version_id IS NOT NULL;

CREATE INDEX DeploymentRevision_form_state_unencrypted ON DeploymentRevision (id)
  WHERE form_state IS NOT NULL;

CREATE INDEX DeploymentRevision_form_state_key
  ON DeploymentRevision (substring(form_state_enc FROM 1 FOR 2)) WHERE form_state_enc IS NOT NULL;
