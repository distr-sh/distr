<br>
<div align="center">
  <a href="https://distr.sh?utm_source=github">
    <img src="https://github.com/distr-sh/distr/raw/refs/heads/main/frontend/ui/public/distr-logo.svg" alt="Distr Logo" height="160">
  </a>
<h1 align="center">Distr</h1>
<br>
<h2>Software Distribution Platform</h2>

Distr is the open-source platform to ship self-hosted software. Start simple, scale as you go. Onboard to Distr and setup Docker Compose POCs in minutes, Helm and air-gapped when the deal needs it. All the tools you need to succeed with offering self-hosted.

### **[Website](https://distr.sh/?utm_source=github)** • **[Quickstart](https://distr.sh/docs/quickstart/?utm_source=github)** • **[Documentation](https://distr.sh/docs/?utm_source=github)** • **[Blog](https://distr.sh/blog/)** • **[Community](https://github.com/distr-sh/distr/discussions)**

<hr>

[![GitHub Repo stars](https://img.shields.io/github/stars/distr-sh/distr?style=flat)](https://github.com/distr-sh/distr)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Artifact Hub](https://img.shields.io/endpoint?url=https://artifacthub.io/badge/repository/distr)](https://artifacthub.io/packages/helm/distr/distr)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://github.com/distr-sh/distr/raw/refs/heads/main/.github/assets/readme-home-dark.webp">
  <img alt="Distr Vendor Portal home page with attention cards for deployments, updates, licenses, support and security, the activity feed and the customers that need attention" src="https://github.com/distr-sh/distr/raw/refs/heads/main/.github/assets/readme-home-light.webp">
</picture>

<hr>

</div>

## Main features

- **Deployment controllers:** Prebuilt Docker Compose, Docker Swarm and Helm controllers install and update your application in customer environments and report status, logs and metrics back.
- **Infrastructure controllers:** The [OpenTofu controller](https://github.com/distr-sh/distr-infrastructure-controllers) provisions and reconciles the cloud infrastructure of BYOC and other Terraform installations, deployed as a regular Distr application.
- **OCI registry:** Distribute Docker images, Helm charts, Zarf packages and any OCI artifact, with per-customer tag access control, pull-through caching and download analytics.
- **Licensing:** Application and artifact entitlements per customer, plus signed JWT license keys your application verifies offline with no call back to Distr.
- **Remote diagnostics:** Container logs, live metrics, deployment status, alerts and customer-initiated support bundles, without access to their infrastructure.
- **Vulnerability management:** Record a security advisory, mark the versions it affects, see which customers deployed or downloaded them and publish the advisory to their portal.
- **Customer portal:** White-labeled install instructions, artifact downloads, credentials and version control per customer organization.
- **Partner management:** Resellers and distribution partners onboard, license and deploy for the customers you assign to them.
- **Air-gapped:** Build a Zarf package in CI, publish it to Distr, transfer it across the gap, deploy offline.
- **Self-hostable:** Apache-2.0. One Go binary plus Postgres 18+, object storage and Loki. Paid plans run self-hosted too.
- Automate everything through the [REST API](#distr-api) and the [SDK](#distr-sdk).

Community Edition is free and Apache-2.0. Paid plans start at $80/month on Distr Cloud, or fully self-hosted with a license key. See https://distr.sh/pricing/.

Check out the hosted version at https://distr.sh/onboarding/.

## Why Distr

Shipping into customer-controlled environments starts with a Helm chart or a Compose file. It ends with license keys, per-customer artifact entitlements, version tracking across every install, update orchestration and a way to debug a deployment you cannot SSH into. Distr is that layer, running today in GovCloud and defense, regulated banking, health tech, manufacturing, enterprise AI and developer tools.

Vendors running Distr in production include [Ozgar AI](https://distr.sh/case-studies/ozgar-ai/) (enterprise AI), [Weave](https://distr.sh/case-studies/weave/) (AI engineering intelligence) and [Basedash](https://distr.sh/case-studies/basedash/) (developer tools). More stories are collected in the [case studies](https://distr.sh/case-studies/).

**Use cases include:**

- On-premises, VPC and self-hosted software deployments
- Bring Your Own Cloud (BYOC) and Terraform infrastructure provisioning
- Edge & Fleet management

Read more about Distr and its core concepts at https://distr.sh/docs/core-concepts/

## Architecture overview

```mermaid
architecture-beta
    group ctrl(cloud)[Distr Cloud or Your Cloud]
    service distr(server)[Distr] in ctrl
    service db(database)[PostgreSQL] in ctrl
    service loki(database)[Loki Log Storage] in ctrl
    service oci(database)[Distr OCI Registry] in ctrl
    service s3(disk)[Object Storage] in ctrl
    oci:R -- L:distr
    db:T -- B:distr
    loki:L -- R:distr
    oci:B -- T:s3

    junction customerjunction

    distr:R <-- L:customerjunction
    customerjunction:T -- B:controller
    customerjunction:B -- T:client


    group controllercustomer(cloud)[Customer Cloud]
    service controller(internet)[Distr Controller] in controllercustomer
    service app(server)[Your Application] in controllercustomer
    controller:L --> R:app

    group ocicustomer(cloud)[Fully self managed customer]
    service client(internet)[OCI client] in ocicustomer
```

## Self-hosting

In case you get stuck, have questions or need help, we're happy to support you,
join our [community forum](https://github.com/distr-sh/distr/discussions).

### Docker

Distr is distributed as a Docker image via ghcr.io.
Check out [`deploy/docker/quickstart`](deploy/docker/quickstart) for our example deployment using Docker Compose.
To get started quickly, do the following:

```shell
mkdir distr && cd distr && curl -fsSL https://github.com/distr-sh/distr/releases/latest/download/deploy-quickstart.tar | tar -x
# make necessary changes to the .env file
docker compose up -d
```

### Kubernetes

Distr is also available as a Helm chart distributed via ghcr.io.
Check out [`deploy/charts/distr`](deploy/charts/distr) for our Helm Chart source code.
To install Distr in Kubernetes, simply run:

```shell
helm upgrade --install --wait --namespace distr --create-namespace \
  distr oci://ghcr.io/distr-sh/charts/distr \
  --set postgresql.enabled=true --set rustfs.enabled=true
```

For a quick testing setup, you don't have to modify the values.
However, if you intend to use distr in production, please revisit all available configuration values and adapt them accordingly.
You can find them in the reference [values.yaml](https://artifacthub.io/packages/helm/distr/distr?modal=values) file.

<hr>

Register your first account at http://localhost:8080/register

The full self-hosting documentation is at https://distr.sh/docs/self-hosting/

Using Distr controllers on macOS? Follow the [macOS guide](https://distr.sh/docs/controllers/distr-on-macos/) to get started.
Using Distr controllers on Windows with WSL2? Follow the [Windows WSL2 guide](https://distr.sh/docs/controllers/distr-on-windows-wsl/) to get started.

### Building from source

To build Distr from source we recommend that you use [mise](https://mise.jdx.dev/) to install all required dependencies, but you don't have to.

All dependency versions and build tasks can be found in the [`mise.toml`](./mise.toml) file, for example:

```shell
# Build Distr
mise run build:distr:community
# Build all docker images
mise run "docker-build:**"
```

## Distr Integrations

Distr offers several ways to integrate with your existing tools and workflows.

### Distr API

Distr provides a comprehensive REST API that allows you to manage deployments, artifacts, controllers, licenses and more programmatically.
The full API reference is available at https://app.distr.sh/docs.

For further details on authentication and usage, see https://distr.sh/docs/integrations/api/.

### Distr SDK

Interact with Distr directly from your application code using our first-party SDK.
The Distr SDK is currently available for JavaScript only, but more languages and frameworks are on the roadmap.
Let us know what you would like to see!

You can install the Distr SDK for JavaScript from [npmjs.org](https://npmjs.org/):

```shell
npm install --save @distr-sh/distr-sdk
```

The full SDK documentation is at https://distr.sh/docs/integrations/sdk/

### GitHub Action

Automate artifact version creation in your CI/CD pipeline with the official Distr GitHub Action.
It is available at https://github.com/distr-sh/distr-create-version-action.

For setup and usage instructions, see https://distr.sh/docs/integrations/gh-action/.

### Distr Skill

The Distr skill teaches coding agents like Claude Code, Cursor, Codex and GitHub Copilot how to prepare your application for self-hosted customers and how to use the Distr API.
It is released together with Distr and follows the [Agent Skills](https://agentskills.io) format.

Install it with the [skills CLI](https://github.com/vercel-labs/skills) for every agent on your machine:

```shell
npx skills add https://distr.sh --skill distr --global
```

To install it as a Claude Code plugin, run:

```shell
claude plugin marketplace add https://distr.sh/.well-known/agent-skills/marketplace.json
claude plugin install distr@distr
```

All installation methods are described at https://distr.sh/docs/integrations/skills/.

## Contributing & Local Development

If you are interested in contributing to Distr or want to modify it for your own needs, check out our [contributing guidelines](./CONTRIBUTING.md).

## License

Distr is licensed under the [Apache License 2.0](./LICENSE). For a hosted version and Enterprise plans, see https://distr.sh/pricing/.
The bundled Grafana Loki is licensed under the AGPL-3.0 and runs as the official, unmodified `grafana/loki` image next to Distr, which does not include or change any Loki code.
All third-party software Distr is built from and ships with is listed with its licenses in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md), and the attribution notices those licenses require are collected in [`NOTICE`](./NOTICE).
