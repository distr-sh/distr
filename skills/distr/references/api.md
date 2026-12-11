# Using the Distr API

The Distr API is the REST API that the Distr web interface itself uses. Everything a user can do there can be automated through it.

## Base URL

Every instance serves the API on `/api/v1`: `https://app.distr.sh/api/v1` for Distr Cloud and `https://<host>/api/v1` for a self-hosted instance. Ask the user which instance they use when it is not clear from the context.

## Endpoints

Every instance serves an interactive reference on `/docs` and the OpenAPI specification on `/docs/openapi.json`, for Distr Cloud https://app.distr.sh/docs and https://app.distr.sh/docs/openapi.json. Look up the endpoint, its parameters and its request body in the specification before you call it.

## Environments

Keep the personal access token in one environment file per Distr instance and organization in `${XDG_CONFIG_HOME:-$HOME/.config}/distr/`, named after the environment, such as `cloud.env`, `staging.env` or `local.env`. A token only works in the organization it was created in, so two organizations on the same instance are two environments.

```shell
DISTR_HOST=https://app.distr.sh
DISTR_REGISTRY_HOST=registry.distr.sh
DISTR_API_TOKEN=distr-...
```

`local.env` points at an instance running on the machine itself, such as the [Docker Compose quickstart](https://distr.sh/docs/self-hosting/docker/), which serves Distr over plain HTTP and the registry without TLS:

```shell
DISTR_HOST=http://localhost:8080
DISTR_REGISTRY_HOST=localhost:8585
DISTR_API_TOKEN=distr-...
```

List the directory to find the environments and ask the user which one to use when there is more than one.

When the file is missing, create it readable by the user alone with the hosts of the instance and an empty `DISTR_API_TOKEN=`, and ask the user to paste their token after the `=` themselves. Never ask for the token in the conversation. When the user has no token yet, have them open https://app.distr.sh/settings/access-tokens, or `/settings/access-tokens` on their own host for a self-hosted instance, which is also **Personal Access Tokens** in the menu behind their photo or user icon in the top right corner. There they click **Create token** and copy the token, which is shown only once. Suggest the **Viewer** role for a task that only reads, such as debugging a deployment, and **User** for one that publishes versions or updates deployments. [Creating a Personal Access Token](https://distr.sh/docs/integrations/personal-access-token/) covers expiry and rotation.

```shell
env_file="${XDG_CONFIG_HOME:-$HOME/.config}/distr/cloud.env"
install -d -m 700 "$(dirname "$env_file")"
[ -e "$env_file" ] || (
  umask 077
  printf '%s\n' \
    'DISTR_HOST=https://app.distr.sh' \
    'DISTR_REGISTRY_HOST=registry.distr.sh' \
    'DISTR_API_TOKEN=' > "$env_file"
)
```

Never write to an environment file that already exists, since it holds the user's token.

The file is loaded as a shell script, so a user who prefers not to keep the token in plain text can have the `DISTR_API_TOKEN=` line read it from a secret store instead, such as the macOS keychain:

```shell
DISTR_API_TOKEN=$(security find-generic-password -s distr-cloud -a "$USER" -w)
```

The user stores the token once with `security add-generic-password -s distr-cloud -a "$USER" -w`, which prompts for it, with one service name per environment, such as `distr-staging` for `staging.env`. On Linux, `secret-tool store --label='Distr cloud' service distr-cloud account "$USER"` stores it and `secret-tool lookup service distr-cloud account "$USER"` reads it. 1Password reads it with `op read` and the item's secret reference. Leave the switch to the user, since it means editing a file that holds their token.

## Keeping the token out of commands and output

- Load the file in a subshell with `.` and refer to the token only as `$DISTR_API_TOKEN`, so its value appears neither in the command you run nor in its output.
- Never display the file or search it (`cat`, `grep`, `head`, `less`), and never print the variable, the environment (`env`, `printenv`, `set -x`) or the request headers (`curl -v`, `--trace`).
- Pass the token on standard input rather than as an argument, since the arguments of a running process are visible to every user of the machine.
- Never copy the token into the project: not into a `.env` file next to the code, a Docker Compose file, Helm values or a CI configuration. CI reads it from a secret of its own, such as `DISTR_API_TOKEN` in GitHub Actions.

## Authentication

Authenticate every request with the token in the `Authorization` header, prefixed with `AccessToken`. Hand the header to curl on standard input with `-H @-`:

```shell
(
  . "${XDG_CONFIG_HOME:-$HOME/.config}/distr/cloud.env"
  printf 'Authorization: AccessToken %s\n' "$DISTR_API_TOKEN" |
    curl -sS --fail-with-body -H @- "$DISTR_HOST/api/v1/applications"
)
```

Since the header occupies standard input, send a request body from a file with `--json @body.json`.

A request acts as the user who created the token.

## Registry login

Log in to the Distr registry with the same token as the password and `-` as the username:

```shell
(
  . "${XDG_CONFIG_HOME:-$HOME/.config}/distr/cloud.env"
  printf '%s' "$DISTR_API_TOKEN" | docker login "$DISTR_REGISTRY_HOST" -u - --password-stdin
)
```

Log in for Helm charts the same way with `helm registry login "$DISTR_REGISTRY_HOST" -u - --password-stdin`, and add `--plain-http` for a registry without TLS such as the one in `local.env`.

## Limits

Each user may send 30 requests per second, 300 per minute and 2000 per hour. Beyond that the API answers `429 Too Many Requests`, so back off and retry instead of sending requests in a tight loop. Request bodies larger than 1 MiB are rejected.

## Further reading

- [Distr API](https://distr.sh/docs/integrations/api/)
- [Registry configuration](https://distr.sh/docs/registry/configuration/)
