ALTER TABLE DeploymentTarget
    ADD COLUMN issues_ignored BOOLEAN NOT NULL DEFAULT false;
