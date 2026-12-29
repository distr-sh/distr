ALTER TABLE DeploymentRevision
  DROP COLUMN configuration_mode,
  DROP COLUMN form_state,
  DROP COLUMN form_state_enc,
  DROP COLUMN form_application_version_id;

DROP TYPE DEPLOYMENT_CONFIGURATION_MODE;

ALTER TABLE ApplicationVersion
  DROP COLUMN form_configuration_data,
  DROP COLUMN form_template_file_data;
