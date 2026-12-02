---
title: Distr API
description: The Distr REST API lets you manage your software distribution programmatically, from publishing artifacts and creating customers to triggering deployment updates. It's the same API that powers the Vendor and Customer Portals.
slug: docs/integrations/api
sidebar:
  label: Distr API
  order: 1
---

Distr exposes a RESTful JSON API that allows you to interact with the platform programmatically.
It is the same API used by the Distr Vendor and Customer Portals.

If you prefer to interact with the API on a higher level of abstraction, you can use our [first-party SDKs](/docs/integrations/sdk/)
that handle authentication and error handling for you, and provide types.

To let a coding agent such as Claude Code, Cursor or Codex use the API on your behalf, follow [Connect Your Agent to Distr](/docs/integrations/connect-your-agent/).

## Base URL

Every Distr instance, no matter if self-managed or the SaaS version, exposes this API under the `/api/v1` path.

## API reference

Every instance serves an interactive API reference at `/docs` and the machine-readable OpenAPI specification at `/docs/openapi.json`.
For Distr Cloud these are [app.distr.sh/docs](https://app.distr.sh/docs) and [app.distr.sh/docs/openapi.json](https://app.distr.sh/docs/openapi.json).

## Authentication

To authenticate with the Distr API, you need to use a Personal Access Token.
To create a Personal Access Token, follow the steps outlined in the [Creating a Personal Access Token](/docs/integrations/personal-access-token/) guide.

For each HTTP request to the API, you need to include the Personal Access Token in the `Authorization` header, as shown here:

```shell
curl 'https://app.distr.sh/api/v1/applications' \
  -H "Authorization: AccessToken <your-access-token-here>"
```

This will authenticate you as the user who created the Personal Access Token for the lifetime of this request.
The token needs to be sent with every request to the API.

## Request Limits

The following limits apply to the Distr API for each user:

- 30 requests per second
- 300 requests per minute
- 2000 requests per hour

If these limits are exceeded, the API will respond with a `429 Too Many Requests` status code.

The API also rejects request bodies larger than 1MiB.
