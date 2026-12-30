---
title: GitHub Actions
description: Automatically create new application versions in Distr whenever you push a release to GitHub, supporting both Docker and Helm applications.
slug: docs/integrations/gh-action
sidebar:
  label: GitHub Action Reference
  order: 5
---

## distr-create-version-action

Distr offers the [distr-create-version-action](https://github.com/distr-sh/distr-create-version-action) GitHub Action that allows you to automatically create new versions of your application in Distr every time you push a new release.
It supports both Docker and Helm applications.

### Key Features

- **Automatic Version Creation** - Create new application versions in Distr on every release
- **Automatic Deployment Updates** - Optionally update all customer deployments to the new version, for a rollout your CI has to gate. Distr's own [automatic updates](/docs/controllers/deployment/#automatic-updates) do this without the workflow, per deployment and for every way a version can be created
- **Docker Support** - Upload Docker Compose files with environment variable templates
- **Helm Support** - Reference Helm charts from OCI or traditional repositories
- **Multi-Organization** - Deploy to multiple Distr instances or organizations in parallel

### Quick Example

```yaml
name: Push Distr Application Version

on:
  push:
    tags:
      - '*'

jobs:
  push-to-distr:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: distr-sh/distr-create-version-action@v1
        with:
          api-token: ${{ secrets.DISTR_API_TOKEN }}
          application-id: ${{ vars.DISTR_APPLICATION_ID }}
          version-name: ${{ github.ref_name }}
          compose-file: ${{ github.workspace }}/docker-compose.yaml
          update-deployments: true
```

### Attaching Additional Resources

The action can attach [additional resources](/docs/controllers/application/#additional-resources) (markdown documents such as release notes or upgrade instructions) to the created version via the `resources` input.
It takes a JSON array where each resource has a `name` and either inline `content` or a `path` to a file on the runner.
With `visibleToCustomers` (defaults to `true`) you control whether a resource is shown to your customers.

```yaml
- uses: distr-sh/distr-create-version-action@v1
  with:
    api-token: ${{ secrets.DISTR_API_TOKEN }}
    application-id: ${{ vars.DISTR_APPLICATION_ID }}
    version-name: ${{ github.ref_name }}
    compose-file: ${{ github.workspace }}/docker-compose.yaml
    resources: |
      [
        { "name": "Release Notes", "path": "./docs/release-notes.md" },
        { "name": "Internal Notes", "content": "For support staff only.", "visibleToCustomers": false }
      ]
```

### Complete Setup Guide

The [Automatic Deployments from GitHub](/docs/integrations/github-actions/) guide covers these topics step by step:

- Creating your application in Distr
- Creating an access token
- Configuring GitHub secrets and variables
- Setting up automatic deployment updates
- Troubleshooting and advanced scenarios

### Additional Resources

- [GitHub Action README](https://github.com/distr-sh/distr-create-version-action/blob/main/README.md) - Complete action documentation
- [hello-distr Example](https://github.com/distr-sh/hello-distr) - Real-world implementation example
- [Personal Access Tokens](/docs/integrations/personal-access-token/) - How to create API tokens
- [Service Accounts](/docs/integrations/service-accounts/) - How to create API tokens that do not depend on a team member
