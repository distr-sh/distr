# CLAUDE.md

Guidance for Claude Code (claude.ai/code) and other agents working in this repository.

## Project

Distr distributes applications to self-managed customers. The Distr server runs in the cloud, controllers run in customer environments and an OCI-compatible registry serves the artifacts.

The component in customer environments is the Distr Controller, never the agent. The name holds for user-facing text, docs, identifiers, file and folder names. Keep the former agent name only where installed controllers or self-hosted configurations depend on it: the deprecated `/api/v1/agent*` routes and the `agent*` fields controllers send to them, the JWT audience `agent`, the Kubernetes label `agent.distr.sh/deployment`, the Helm secrets `sh.distr.agent.v1.*`, the field managers `distr-agent*`, the manifest revisions older than the current one, the resource names, compose service and Helm field manager of targets with `LegacyControllerName` (the `controllerName` template variable) and the `AGENT_*` env var aliases of Distr itself. Never add an `agent*` alias to the user-facing API or the SDK.

That server is called Distr, never Hub. The name holds for user-facing text, for identifiers in configuration users write (Helm values, Compose services, Kubernetes labels) and for file, folder and mise task names. Reintroducing "Hub" anywhere is a regression.

A deployment target is a "deployment" in user-facing text: UI copy, activity feed entries and 4xx bodies. Keep "deployment target" for identifiers, the API and the docs that explain the data model.

"Control plane" is a category, not a name. Keep it where it explains an architecture in general (BYOC, Kubernetes, what a vendor's SaaS does), and never use it as a second name for our own server: write "Distr", not "the Distr control plane" or "the control plane".

The skill in `skills/distr/` is the Distr skill, never the agent skill. Keep "Agent Skills" only for the specification on agentskills.io and the `.well-known/agent-skills/` path it defines.

## Repository layout

- `cmd/distr/`: Distr itself, a Go backend on chi/v5 serving the REST API on `/api/v1` and the compiled frontend on `/`.
- `cmd/controller/docker/`, `cmd/controller/kubernetes/`: the controllers that run Docker Compose and Helm deployments in customer environments and report logs and metrics back.
- `frontend/ui/`: the Angular app (standalone components, TailwindCSS 4, SCSS, Flowbite), built into `internal/frontend/dist/ui/`.
- `sdk/js/`: `@distr-sh/distr-sdk`, a standalone pnpm project. Prefer its high-level `DistrService` over the low-level `Client`, and run its examples against the config in `src/examples/config.ts`.
- `website/`: the docs and marketing site, a standalone pnpm project with a Prettier config of its own.
- `skills/distr/`: the Distr skill. Keep it a routing layer to the documentation on `distr.sh/llms.txt` rather than a copy of it. `skills/build.go` packs the skill for the GitHub release and the discovery index on `distr.sh/.well-known/agent-skills/`. Keep what an installer must not copy outside `skills/distr/`.
- `internal/`: the backend. `db/` holds every query, `handlers/` the HTTP handlers, `respond/` their adapter and response types, `api/` their request and response structs, `routing/` the routes and middleware, `mapping/` the conversions between `api` and `types`, `types/` the database models, `svc/` the services, `authn/` the authentication providers, `logstore/` the Loki-backed log records, `registry/` the OCI registry, `advisory/` the advisory visibility rules and `migrations/sql/` the schema.

PostgreSQL is reached through pgx/v5, registry blobs and Loki chunks live in S3-compatible object storage and deployment logs live in Loki rather than in the database. Timestamp columns are `TIMESTAMP`, never `TIMESTAMPTZ`.

## Commands

Build, test, lint and format through mise. Never invoke `go build`, `go test`, `golangci-lint` or `pnpm` directly.

```sh
mise run build:distr:community # includes the frontend
mise run build:controller:docker
mise run build:controller:kubernetes
mise run build:sdk             # after every SDK change
mise run build:website
mise run build:skill
mise run test:go
mise run test:frontend
mise run lint                  # :app, :go, :frontend, :migrations, :website, :skill for parts
mise run format                # everything; :app, :go, :frontend, :website for parts
```

Binaries land in `dist/`. Go formatting is configured in `.golangci.yml` and the frontend in `.prettierrc.mjs`; `mise run format:website` also deletes unreferenced images.

## Go Code

- Use `context.Context` for request-scoped values and cancellation, and the `internal/context` helpers to read the logger, database and user from it.
- Do not add new accessors to `internal/context`. They belong in the package that defines the stored type (e.g. `logstore.NewContext`/`logstore.FromContext`), which also avoids import cycles.
- Query through the `internal/db/queryable.Queryable` interface, which covers both `*pgxpool.Pool` and `pgx.Tx`, and collect rows with `pgx.CollectRows`, which closes them itself. Only a query iterated manually needs `defer rows.Close()`.
- Write an HTTP handler as a plain `func(*http.Request) (respond.Responder, error)` registered with `respond.Handler(...)`, never as a factory returning a closure; handlers that differ in one step share a helper taking the request (`patchImage`). Write a middleware that loads an entity into the context the same way, as a `func(*http.Request) (*http.Request, respond.Responder, error)` registered with `respond.Middleware(...)`, next to the handlers that read it in `internal/handlers`. A middleware that knows no specific resource belongs in `internal/middleware`, and one there that only rejects is a `guard`. Decode the body with `decodeJSON`. Chain consecutive steps that can fail into one if/else if/else with each step in the init statement and the success path in the final else (`if advisory, resp, err := requireAdvisory(r); resp != nil || err != nil { return resp, err } else if references, err := db.GetAdvisoryReferences(ctx, advisory.ID); err != nil { … } else { … }`) rather than a series of early returns.
- Answer every expected failure on the left as a `respond.ErrorResponse` (`return respond.NotFound("secret not found"), nil`), mapping the errors a handler expects from below, mostly the `distrerr.Err*` sentinels from `internal/db`, to what they mean for that action. Return only unexpected errors on the right, wrapped with context (`fmt.Errorf("failed to get secrets: %w", err)`), and leave logging, Sentry and the 500 to `respond.Handler`. A helper shared by many handlers whose rejection is the same for all of them (`decodeJSON`, `customerScope`) returns that rejection as a `respond.Responder`. Never create a `distrerr` error in a handler or its helpers only to map it back to a 4xx; a validator whose every error is a 400 returns a plain error like `request.Validate()`. Stream a body produced while answering, an export being the example, with `respond.Writer`, never by writing to the `http.ResponseWriter`. Register a handler the browser navigates to, the OIDC endpoints being the example, with `respond.HandlerWithFallback`, so an unexpected error redirects the user instead of showing a bare 500. Never call `CaptureException` in a handler. Rate limit on the route with `httprate.LimitBy` and a key function in `internal/middleware`, never with a limiter inside the handler.
- Reject a request from inside a transaction with `runTx` or `runTxRR` in `internal/handlers`, whose closure returns `(respond.Responder, error)` like a handler: a Responder rolls the transaction back and answers the request. Collect what the response to a committed transaction needs into a variable outside the closure and answer after `runTx` returns.
- Log with zap: `logger.Info("message", zap.String("key", value))`.
- Route what a dependency logs in a controller into the controller's zap logger with `controllerlogging.Redirect`, which covers logrus and the standard library logger. Only what passes through zap reaches Distr, so anything else ends up in the controller's container output alone.
- Report exceptions with `sentry.GetHubFromContext(ctx).CaptureException(err)`. Use `sentry.CurrentHub()` in a background job, since a job context carries no hub and taking one from it panics.
- Give types in `internal/types` `db:` tags only. Never serialize one into a response and never embed one in an `api` type. `api.OrganizationResponse` and `api.LicenseKeyRevision` do embed one; they are legacy, do not copy them.
- Give every endpoint its own struct in `api/` and put both conversion directions in `internal/mapping`: `XToAPI` for model to response, `XToInternal` for request to model, with `mapping.List(...)` for slices. Never assemble an `api.*` or `types.*` struct field by field in a handler.
- Reference shared string enums (`types.UserRole`, `types.DomainType`, `types.OIDCProvider`) from `api` instead of duplicating them.
- Use `new(value)` to obtain a `*T` from a typed value (e.g. `new(types.UserRoleReadOnly)`). Do not use `util.PtrTo`.
- Use `errors.AsType[E](err)` where the target type is known at the call site, since it needs no pre-declared variable: `if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code == pgerrcode.UniqueViolation`. Keep `errors.As` where the target is an interface a caller passes in.
- Write 4xx bodies for the end user. The frontend forms display them verbatim (`getFormDisplayedError`), so put anything only a developer can use into the log instead. Name an entity in plain words ("license key"), never as its Go type (`LicenseKey`).
- Declare the 404 of an entity once in `internal/handlers/not_found.go` and return that variable, never an inline `respond.NotFound(...)`.
- Scope what a request reads and writes by the customer and partner organization of its auth info (`CurrentCustomerOrgID`, `CurrentPartnerOrgID`), never by the user's membership (`db.GetOrganizationMembership`), since a vendor or partner member can be in the lens of one of its customer organizations (see `lens.Lens`). Read the customer organization a request looks at as `cmp.Or(LensCustomerOrg(), CurrentCustomerOrg())`. Guard what belongs to the membership itself, personal access tokens being the example, with `middleware.RequireNonLensContext`.
- Answer an id the caller may not reach exactly like a missing one: a path id with its 404, a body or filter id with a 400 (`invalidCustomerScope` for a customer). Never answer it with a 403, which confirms the entity exists; keep 403 for roles, plans and limits. Do not check a filter id that only narrows a query already scoped to the caller (`deploymentTargetFilter`), since an unreachable id matches nothing there.
- Hash a credential that is CSPRNG output, an access token secret being the example, with the digest in `internal/authkey`, and have the statement that looks it up also check the expiration and record the use (`db.AuthenticateAccessToken`). Never read the row, compare in Go and write it back, which authenticates a credential revoked in between. Keep the argon2id hashing in `internal/security` for what a human chose (passwords) and for long-lived shared secrets (deployment target keys).

## Frontend Code

- Use standalone components (no NgModules), reactive forms and `inject()` rather than constructor injection for dependencies (`private readonly http = inject(HttpClient)`). `standalone: true` is the default and never needs writing, and neither does `changeDetection: ChangeDetectionStrategy.OnPush`. Set `changeDetection` only to opt a component out with `ChangeDetectionStrategy.Eager`, and drop that opt-out once the component's state is fully signal-based.
- Give services `providedIn: 'root'`, and list one in a component's `providers` only where the subtree has to share exactly that instance (`OverlayService` and `ImageUploadService` on `AppComponent`).
- Split a component into `component-name.component.ts` and `.html`, plus a `.scss` only when it needs styling beyond utility classes in the template.
- Type API models with the interfaces in `app/types/`. Never type a value `any` or `unknown`, and do not widen a type with `| undefined` or `?` where the value is always present.
- Use [signals](https://angular.dev/guide/signals) for inputs, child views and anywhere else the current Angular version supports them.
- Use `takeUntilDestroyed` rather than a manual `destroyed$` subject, and [CSS-based animations](https://angular.dev/guide/animations) rather than using the deprecated `@angular/animations` package.
- Self-close components without content: `<fa-icon [icon]="faPlus" />`.
- Take icons from the icon library, never as an SVG path, and keep the name identical in the import, the component and the template (`faServer`, not `serverIcon`). This covers CSS too: never hand-write an inline SVG or a `url("data:image/svg+xml,...")` background, not even to restyle a browser or Flowbite default.
- Build every modal on `app-modal`, which draws the frame, the heading and the close button, and put its buttons into the `modalFooter` slot. Wrap `app-modal` in the `<form>` when the footer holds the submit button. Leave the position to `showModal`: give the outermost element its width and `max-h-full overflow-y-auto`, never a margin or a `positionStrategy`.
- Build every drawer on `app-drawer` the same way: the submit button goes into the `drawerFooter` slot, which stays visible while the body scrolls, a line below the heading into `drawerDescription` and a button next to the heading into `drawerActions`. Give the outermost element its width and the `animate-fly-in-right` and `animate-fly-out-right` animations.
- Leave responsive classes out of modals. They are for desktop only.
- Name a component opened with `overlay.showModal` `*ModalComponent` and one opened with `showDrawer` `*DrawerComponent`, never `*DialogComponent`. "Dialog" stays for `DialogRef` and `ClosableDialog`, which serve both. `ConfirmDialogComponent`, `ImageUploadDialogComponent` and `SupportBundleCreateDialogComponent` are legacy, do not copy them.
- Never bind a template to a method call (`@if (getUsage(x))`, `{{ formatFoo(y) }}`); use a `computed` instead. Every template expression is re-evaluated on each change detection pass, once per instance of the view, so a page with many rows multiplies the work. Anything a template reads indirectly has to be just as cheap: a getter or service method must not decode, parse or re-derive (see the claims cache in `AuthService`).
- Never let a pipe perform I/O. Angular creates one pipe instance per binding, so an `HttpClient` call inside `transform` becomes one request per element, and the browser's HTTP cache does not help because every instance still runs the interceptor chain. Put the request in a `providedIn: 'root'` service that caches by key and shares the in-flight observable with `shareReplay`, and reduce the pipe to a delegate (see `SecureImageCache` and `SecureImagePipe` in `frontend/ui/src/util/secureImage.ts`).
- Read `ReactiveList`-backed data fresh: a list page calls `refreshInBackground(...)` for every such list it shows, and a drawer, modal or detail page waits for `get(id)` (or `refresh()` where there is no detail endpoint) behind `loadWhileOpen` or a spinner before it renders. The page's own uncached data needs no second fetch.
- Never mutate a cached object. Save the server's response, or call `get(id)` when the response is not the whole entity.
- Feed a page that combines several resources from their existing endpoints, extended with the fields it lacks, and map the responses into view models in the frontend (see `customer-home-mappers.ts`). Never add an aggregate endpoint per page. Only data no existing endpoint can be extended for, like the activity feed, gets an endpoint of its own, named after what it returns and assembled in Go from the existing queries.
- Return a `Promise` from a service method that exists for its side effect, `refresh()` being the example, so a caller cannot forget to subscribe. Everything that is a stream (`list()`, the CRUD methods) stays an `Observable`, and a reactive consumer wraps the promise in `from(...)`.
- Never start an HTTP request or other async work inside a `subscribe` callback. Compose it with `switchMap`, or write the handler as an `async` method with `await firstValueFrom(...)`, which is what most event handlers here do.
- Pass a caught error through `getFormDisplayedError` before handing it to `ToastService`, never the raw object, and confirm a destructive action with `overlay.confirm(...)` first.
- Parse the value of a date input with `dayjs(value)`, never with `new Date(value)`, which reads a date without a time as UTC midnight. Format a local day with `dayjs(...).format('YYYY-MM-DD')`, never with `toISOString()`.
- Transform text with Tailwind utilities (`capitalize`, `uppercase`, `lowercase`) rather than in TypeScript.
- Pluralize with [NgPlural](https://angular.dev/api/common/NgPlural) instead of a ternary like `count === 1 ? 'day' : 'days'`:

  ```html
  <ng-container [ngPlural]="count()">
    <ng-template ngPluralCase="=1">day</ng-template>
    <ng-template ngPluralCase="other">days</ng-template>
  </ng-container>
  ```

- Reuse the shared `distr-*` classes from `frontend/ui/src/styles/theme.scss` (`distr-input`, `distr-checkbox`, `distr-radio`, `distr-label`, `distr-table-row`, `distr-table-cell`, …) instead of repeating their utility chains inline, and add one there when an element's styling repeats across the app. Append only what is specific to the element (e.g. `indeterminate:bg-[length:65%_65%]` on a `distr-checkbox`), and express a state Tailwind has a variant for (`disabled:`, `read-only:`) inside the shared class so every instance behaves the same. Define a variant class such as `distr-input-raised` below the class it overrides, since `@layer components` resolves by source order. Tailwind scans this file, so describe a class rather than pasting a full `class="..."` attribute into it. The website copies some of these classes into `website/src/styles/distr.css`; change a copied class in both files.
- Check how a shared control is already used before inventing a pattern for it. The indeterminate "select all" checkbox, for example, needs nothing beyond `distr-checkbox`.
- Make a table row that opens a detail page, drawer or modal clickable with `appClickableRow` (`ClickableRowDirective`), never with a link stretched over the row, which prevents selecting the row's text.
- Show that a table has no entries with a `distr-table-empty` row holding a single cell that spans all columns, and that a list built from cards or other elements has none with `distr-empty-state`.
- Put `app-page` in routed components only, exactly once per rendered page, never in a component embedded in another page. When such a component is also routed on its own, give that route a thin wrapper that adds the `app-page` (e.g. `CustomerLicenseDetailPageComponent`, `ApplicationsPageComponent`). Give every routed page a `title` on its route, which `app-page` shows as the page heading and `PageTitleStrategy` as the tab title, and never write the page heading into the template.
- Build a page for signed-out users (login, registration, password reset, maintenance) on `app-auth-page` instead of `app-page`, and pass its heading as `heading`.
- Put styling a component always needs on the component itself via `host: {class: '…'}` (e.g. `app-search-bar`, `app-editor`), and leave only what varies per call site in the template.
- Keep styling used by a single component in its own `.scss` rather than in `theme.scss`, and start that file with `@reference '<path>/styles/tailwind.css'`, or `@apply` fails the build with `Cannot apply unknown utility class`. Tailwind compiles each component stylesheet on its own, and that entry point holds the `@theme` tokens and the `dark` variant, so keep it plain CSS: `@reference` cannot read Sass. Prefer the `.scss` file over an inline `styles` block, since Tailwind scans `.ts` files and emits utilities found there into the global stylesheet as well.
- Never map Tailwind utility chains in the component class to pick a variant at runtime. Put the variants into the stylesheet.
- Write a Tailwind chain as one literal string where it applies, in `host: {class: '…'}` or in the template, never interpolated from a TypeScript constant (`class: \`distr-badge ${colors}\``). Pick a chain that varies with a value by an `@switch`over that value in the template, one element per case with its literal classes, rather than returning classes from TypeScript. A chain that repeats across the app becomes a shared class in`theme.scss`.
- Render every badge, whether a state, a free-form label, a deployment type or an artifact tag, as `distr-badge`, which is blue, plus a `distr-badge-<variant>` for any other color. Do not write a new pill inline, add a badge class of its own or add colors next to a feature. Map a domain value to a `BadgeVariant` in the feature's display helper and render it through a small badge component (see `advisory-badges.ts`, `SupportBundleStatusBadgeComponent`), which also keeps the mapping out of the template.
- Do not put an icon next to a heading unless it carries information, like the status icon of a colored card. Decorative icons belong only to the sidebar entries and to the cards of a dashboard (the home pages, the customer overview), where every card heading has one.
- Render every inline notice with `app-alert`, whose `type` (`success`, `info`, `warning`, `error`) picks the colors and the icon. Pass a title as `heading`, mark a button or link with `alertActions` to place it on the right and set `dismissible` for one the user can close. Show a former "error" that the user can still act on as a `warning`, and keep `error` for what has failed or expired. Do not write the box or the icon inline and do not prefix the text with "Warning:". A one-line caution under a form field takes `distr-hint-warning` instead.
- Mark the label of a required field with `distr-label-required` and render a validation message below a field with `distr-field-error`, never with a red `*` or red text written inline.
- Style a link in running text with `distr-link` and one inside an `app-alert` or a `distr-hint-warning` with `distr-link-inherit`. Never write a link color chain inline.
- Wrap a danger zone panel in `distr-danger-zone`.
- Give a page that a vendor also manages per customer the shape the notifications page has: an inner component with a `customerOrganizationId` input that scopes what it reads and writes, used without it on the organization page and with it in a tab of the customer detail page in `customerDetailTabs` that reads the customer from the parent route and passes it in. Scope such an endpoint with a `customerOrganizationId` parameter resolved through `customerScope` rather than by widening what a list returns.
- Switch between the sections of a page, a modal or a drawer with `app-tab-bar`, with `size="sm"` inside a modal or a drawer, and use `app-pill-tab-bar` only for a switch nested inside one section (Docker or Kubernetes for the connect script, applications or artifacts in an advisory's versions). Do not write the buttons of either inline, and do not give a list of configurations one route per kind when one table can show them all.
- Declare the tabs of a routed page with `defineRoutedTabs` in a `*-navigation.ts` next to it, with `visible` and `locked` predicates like the sidebar definitions in `app/navigation/` (see `organization-settings-navigation.ts`). Render them with `app-routed-tabs` and take each tab route's guard and title and the redirect to the first openable tab from the same definition.
- Link into a tab only for users who may open it, checked with `canOpen` on the tab definition of the page it belongs to, and ask everyone else to contact an administrator instead.
- Style every action button with `distr-btn-primary`, `distr-btn-secondary`, `distr-btn-danger` or `distr-btn-danger-solid`, sized with `distr-btn-sm` or, in a compact filter row, `distr-btn-xs`. Dropdown entries, tabs and links in running text are not action buttons, and a button showing only an icon takes `distr-btn-icon`. The classes already lay out an icon next to the label, so add neither `inline-flex`, `text-sm`, padding, `text-white` or `disabled:` utilities to the button nor a margin or a size to its icon. Narrow the gap with `gap-1` only on a button inside a table row or a card's row of actions.
- Use `app-badge-select` where the state a badge shows can also be set, rather than a row of buttons or a separate `<select>`. It emits the picked value instead of writing it, so the caller sends the request and passes back what the server returned.
- Put `distr-dropdown-panel` on the root element of every dropdown overlay: a wrapping `<div>` when the panel holds more than the list, the `<ul>` itself when it does not. Give the entries `distr-dropdown-item`, with `distr-dropdown-item-danger` for a destructive action and `distr-dropdown-item-warning` for one that needs caution, and put `distr-dropdown-divider` on an empty `<li>` for a section break. The item class goes on the `<button>` or `<a>`, never on the enclosing `<li>`, so the hover area and the click area match. Do not write a dropdown row inline and do not reintroduce the `divide-y` separators the panel replaced. Dropdowns whose entries are checkboxes are the exception: their rows stay bordered and wrap the checkbox and its label in `distr-dropdown-checkbox-item`.

## Database Access

Route every database access through `internal/db/`. Never write raw SQL in a handler or service; add the query to the matching file in `internal/db/` instead.

Use `now()` for the current time, never `current_timestamp`, in `internal/db/` and in the migrations in `internal/migrations/sql/`, including column defaults.

Never write `COMMENT ON COLUMN` or `COMMENT ON TABLE`. What a column means belongs on its field in `internal/types`, where it is read and reviewed; a comment in a migration is invisible there and cannot be changed without another migration.

```go
err := db.BeginFunc(ctx, func(tx pgx.Tx) error {
    // Do queries with tx
    return nil
})
```

### Batch Inserts

Insert multiple rows with `pgx.CopyFrom` and `pgx.CopyFromSlice`, never with `INSERT` in a loop.

```go
_, err := db.CopyFrom(
    ctx,
    pgx.Identifier{"tablename"},
    []string{"col1", "col2"},
    pgx.CopyFromSlice(len(items), func(i int) ([]any, error) {
        return []any{items[i].Col1, items[i].Col2}, nil
    }),
)
```

### Enum Types

Model a closed set of values as a Postgres enum type, not as a `TEXT` column with a `CHECK (col IN (...))` constraint. Save `CHECK` for cross-column invariants such as `(type = 'docker') = (scope IS NULL)`.

Register a new enum type and its array type, prefixed with `_`, in the `AfterConnect` type list in `internal/svc/db_pool.go`, e.g. `CUSTOM_DOMAIN_TYPE` and `_CUSTOM_DOMAIN_TYPE`; without it pgx cannot encode Go values into the enum's OID. Cast query parameters to the enum type rather than to `TEXT`, since Postgres does not coerce `text` to an enum: `unnest(@domainTypes::CUSTOM_DOMAIN_TYPE[])`. Pass the Go string type itself (`[]types.DomainType`), not `[]string`.

### Encrypted Columns

Read the doc comments of `internal/dbcrypto` and `internal/db/encryption.go` before you touch an encrypted column; they explain the stored format and what a value is bound to.

- Declare every encrypted column once in `internal/db/encryption.go`, as a package-level variable that `EncryptedColumns` also lists, and reference that variable from the queries that read and write it. Never name such a column as a loose string at a call site, and never leave one out of `EncryptedColumns`.
- Type the field in `internal/types` as `dbcrypto.String`, `*dbcrypto.String` or `dbcrypto.Bytes`, never as `string` or `[]byte`.
- Read through `column.Output(alias)`, or `column.Value(alias)` where a column alias is not allowed, and use `column.IsSetValue(alias)` for the boolean an API exposes in place of the secret itself.
- Write only the `_enc` column, from `column.Encrypt`, `EncryptPtr` or `EncryptBytes`, and set the plaintext column to `NULL` in the same statement.
- Declare the scope as every column of the same row that an authorization check reads, most specific first, e.g. `encrypted("Secret", "value", "customer_organization_id", "organization_id")`, and pass `dbcrypto.ScopeOf` for a nullable one.
- A statement that writes a scope column has to write the encrypted columns of that row in the same statement, and one that does not has to require the scope it sealed for in its `WHERE` (see `UpdateSecret` and `UpdateArtifactUpstream`).
- Treat renaming a table or a column, or changing what a column is scoped to, as a data migration: it invalidates every value in that column until `maintenance encrypt-database` has rewritten them.
- Call `dbcrypto.Init(env.DatabaseEncryptionKey())` in the `PreRun` of every command that touches an encrypted column, and never make `dbcrypto` read `env` itself.
- Do not encrypt a column that a query looks up by value. Narrow the row down by its id and compare in Go with `subtle.ConstantTimeCompare` (see `db.GetSupportBundleByBundleSecret`).

### Read-only Database

`DATABASE_READONLY_URL` optionally configures a replica, which `ContextInjectorMiddleware` injects with `WithReadonlyDB`. Apply `middleware.UseReadonlyDB` to a route to serve it from there; the middleware swaps the context's active db so every `db.*` call in the handler follows, and does nothing when no replica is configured.

- Apply it only to routes that run read-only queries exclusively.
- Prefer logs, analytics, dashboards, metrics and status timeseries. Keep it away from anything the frontend refetches after an update, and from read-after-write workloads, since the replica may lag. The OCI registry always uses the primary: container clients rely on immediate consistency for push then pull, multi-arch index push and signing.
- Place it after the authentication and authorization middleware so those lookups keep hitting the primary. Add it last to the router's `r.Use(...)` when the whole router is read-only; otherwise wrap only the read routes in a group.

## Scheduled Jobs

A job has to be runnable from outside the Distr process, since a high-availability installation would otherwise run it once per replica. Register it in `internal/svc/jobs_scheduler.go` behind its own `*_CRON` env var that defaults to unscheduled, give it a subcommand (`cleanup` for pruning, `maintenance` for everything else) and add a `cronJobs` entry to `deploy/charts/distr/values.yaml` that calls it. Never make behavior outside the job depend on whether its cron is scheduled: in the chart it never is, because the CronJob runs it.

Give a one-time migration such as `maintenance encrypt-database` the subcommand and nothing else: no `*_CRON` env var, no `cronJobs` entry and no Helm hook. Document the command on the website instead, and let Distr log on startup that there is work left.

## Subscription Gating

Gate a feature in Go by a `types.Feature`, never by the subscription type: check it with `middleware.FeatureFlagMiddleware` or `Organization.HasFeature`, and map every customer feature it unlocks to it in `types.CustomerOrganizationFeatureRequirements`. Decide what a plan grants in `types.FeaturesForSubscriptionType` alone, and grant a new plan feature to the existing organizations in a migration.

Gate a feature in the frontend by a `Feature` as well: check it with `FeatureFlagService` and lock an entry point with a `FeatureLock` (`app/types/feature-lock.ts`), which derives the plan it offers from the features, so never name a plan in a lock. Change `FEATURE_UPGRADE_PLANS`, the `Feature` type and `CUSTOMER_FEATURE_REQUIREMENTS` together with the Go code they mirror, as their comments say.

Grant a feature every paid plan shares through `SubscriptionType.IsPro()`, the denylist of the lower plans in `types.NonProSubscriptionTypes`, so a new paid plan inherits it. Name plans only for a tiered feature such as `types.BusinessFeatures`.

Gate what a customer organization may configure for itself with a `types.CustomerOrganizationFeature`, the way `alerts` does: the toggle on the customers page, the entry point on the page the feature belongs to rather than in the sidebar, the router guarded with `middleware.CustomerFeatureMiddleware` and the rows a customer may link narrowed down in `internal/db`, so hiding the UI is not what protects them.

Keep the two sources of organization features (`types.Feature`) apart. Only the plan-managed ones, granted by `types.FeaturesForSubscriptionType` and collected in `types.PlanManagedFeatures`, may be revoked when an organization loses its plan. The rest is granted out of band (`vendor_billing` by staff, `pre_post_scripts` and `artifact_version_mutable` by an organization admin in the settings) and has to survive plan changes and edition reconciliation. Remove `types.PlanManagedFeatures` from the `features` array to revoke a plan; never overwrite the whole array. Clean up what a revoked feature leaves behind (user roles, entitlements) by the missing feature, after the plan has revoked it, never by the subscription type.

## Sending Mail

Never take the mailer straight from the context. An organization can configure its own SMTP server (`CustomEmailConfiguration`), which overrides the instance mailer built from the `MAILER_*` env vars, so resolve the transport with `custommail.MailerForOrganization(ctx, orgID)` and the sender address with `custommail.FromAddressOrDefault(ctx, orgID, branding)`. Both fall back to the instance defaults when the organization has no enabled configuration. Neither falls back when sending through a configured server fails, because the instance mailer would then send from a domain that server's sender address does not belong to, which fails SPF, DKIM and DMARC and hides the misconfiguration.

Send a mail about the user's account, an invitation or an email verification being the example, with `custommail.MailerAndFromAddressForUserAccount` instead, and take the host of a link that carries a token from `customdomains.UserAccountDomainOrDefault`. An account is shared by all organizations of its user, so an organization may send such a mail through its own server or link to its own domain only if it is the user's only organization. A password reset has no organization to pass and checks `userauth.OnlyOrganization` itself.

Pass the organization explicitly rather than reading it from the authentication. Background jobs carry no authentication (`internal/jobs/runner.go`), and notification mail is sent from exactly there.

## Input Trimming

Never trim a single request field by hand. `validation.TrimStrings` in `decodeJSON` and the frontend's `trimInterceptor` trim request body strings generically; where surrounding whitespace matters, opt out with `trim:"-"` and `skipTrim()`.

## API Routes

Define routes in `internal/routing/`, grouped by what they authenticate with: public, user (JWT), admin, controller token and the OCI registry's own scheme.

Apply a middleware that only one router needs, a feature middleware being the example, inside that router, never at its mount in `routing.go`. Only what a whole group of routers shares belongs there.

Guard every user-authenticated route that writes with a role middleware (`RequireReadWriteOrAdmin`, `RequireAdmin`) and with `middleware.BlockSuperAdmin`, since super admins pass every role check but must stay read-only. Creating an organization is the exception, which super admins may do (see `mayCreateOrganization`).

Start every user-authenticated router with `requireAccessTokenScope` and a resource, or reject access tokens with `middleware.RequireNonAccessToken` and hide the route with `option.Hidden` or `option.GroupHidden`; `TestEveryUserRouteDecidesOnAccessTokens` fails otherwise. The method decides whether a token needs the read or the write permission, so never give a GET a side effect. Name a new resource in the plural for a collection (`applications`), in the singular for an area (`licensing`) and in snake_case for two words. Add it with both permissions to the `ACCESS_TOKEN_SCOPE` enum, to `types.AllAccessTokenResources`, to `AccessTokenResource`, `ACCESS_TOKEN_RESOURCES` and `WRITABLE_RESOURCES` in the frontend and to the table on the personal access token docs page, and when it takes over routes from an existing resource, grant it in the same migration to every token that holds the old one.

Keep the OpenAPI spec valid, which the `chiopenapi` router generates from the route definitions. Declare path parameters, query parameters and request bodies with `option.Request()` and a struct using `path:`, `query:` and `json:` tags, composing path param structs with body request structs by embedding as the existing routes do. An endpoint with neither parameters nor a body needs no `option.Request()`.

## Generated URLs

Never hard-wire `https://` into a URL built for this instance. A hard-wired scheme breaks every locally running instance, and for the OIDC callback URL it produces a URL that disagrees with the `redirect_uri` the login sends. Take the scheme from `env.HostScheme()`, which reads `DISTR_HOST` (https unless it says http) and returns the `env.URLScheme` enum (`env.SchemeHTTP` / `env.SchemeHTTPS`); compare a parsed URL's scheme against that enum rather than against a bare `"https"` string.

- On the host of the current request, use `handlerutil.GetRequestSchemeAndHost(r)`. It keeps the request's host, so a request on a custom domain stays there, and takes the scheme from the configuration rather than the request, which arrives as plain http behind a TLS-terminating proxy.
- On another host, use `env.HostScheme()` directly: an organization's custom domain in `customdomains.withScheme`, the login forwarding target and the OIDC callback URL an administrator has to register (`oidc.CustomCallbackURL`).
- In the frontend, use the protocol of the current page.

Build the host through the `internal/customdomains` resolvers, never from `db.GetCustomDomains` directly, since only the resolvers drop unverified domains. Do not add that filter anywhere else. Listing a caller's domains and resolving the host of an incoming request deliberately accept unverified ones.

## Comments

Write as few comments as possible. A comment has to say something the code cannot; anything else is noise that goes stale and has to be reviewed forever.

Do not write a comment that:

- Restates the code or the name below it, including a doc comment on a self-explanatory type, field, function or env getter. A getter named after the value it returns needs no comment saying that it returns that value.
- Explains the change you are making, why it is correct or what was there before. That belongs in the commit message or the pull request description.
- Narrates a step of an obvious sequence (`// send the request`, `// parse the response`).
- Explains a styling or layout choice in a template, or a language detail a reader of that language already knows.
- Repeats the documentation, a rule in this file or a linked ticket.

Do write a comment that records something a reader cannot see:

- A constraint imposed from outside the code, such as a requirement of a third-party API, a browser or protocol quirk or a database limitation the code works around.
- Why a non-obvious approach was chosen, when the obvious one is wrong or breaks something.
- A deliberate invariant that a future change would silently break.

## Tests

Only write a test or a lint check that could fail for a real reason. Every test is code that has to be maintained, and one that restates the implementation costs maintenance without ever catching a bug.

- Assert with [Gomega](https://onsi.github.io/gomega/) in Go tests.
- Do not test guard clauses, getters, plain mappings, a single `if` branch or that a value passed in comes back out.
- Do not write a test whose assertion is trivially true because the dependency it needs is not configured in tests.
- Do test what is hard to get right and expensive to get wrong: wire formats sent to third parties, fail-closed security behavior, parsing, gating whose rule is more than one condition and non-trivial query or business logic. A single condition deciding who sees a field needs no test, however security relevant it is.
- Prefer a few focused tests over an exhaustive matrix of near-duplicates.
- Do not put a test in the controller `main` packages under `cmd/controller/`. They build their clients in package-level variables through `util.Require`, which panics before `TestMain` can set the controller's environment variables. Extract the part that needs no Docker or Kubernetes client into a package under `internal/` and test it there.

## Branches

Keep the changes on the branch you work in to the one fix, feature or refactoring it exists for, since every branch becomes exactly one pull request.

- Commit only what that task needs. Never make changes unrelated to it, such as refactoring, renaming, moving or reformatting other code, updating dependencies or fixing unrelated bugs, typos and rule violations. A refactoring the task itself calls for, like extracting a shared function instead of duplicating code, is part of the task.
- Split a task with independent parts, or one that needs a preparatory refactoring, across separate branches, and land the preparation first.
- Never widen the branch, create another branch or pull request or commit to a different branch on your own. When you notice something worth changing outside the task, finish the task and tell the user what it is and where it is. Make that change only when the user asks for it, and ask whether it belongs on this branch or a separate one.
- When you come across a legacy pattern or code that breaks these rules, encourage the user to clean it up in a small refactoring on a separate branch, one pattern per branch, and name the files it affects.
- Treat review feedback that asks for something outside the task of the branch the same way: tell the user instead of committing it.

## General rules

- Keep this file current, and add a rule for it whenever a user asks you to do something differently than you did.
- This file holds instructions and conventions for the agent, not technical documentation. Add a rule that changes what an agent does; never a description of how a feature, endpoint or subsystem works. That belongs in the code, in a doc comment or on the website.
  - Write every rule as an instruction: what to do, what not to do and where. A rule needs no paragraph explaining the design it protects, no threat model and no history of what was there before. Where an agent has to understand the mechanism to follow the rule, point it at the doc comment or the docs page that explains it rather than restating them here, since a copy here goes stale without anything failing.
  - When you add a rule, check whether the surrounding section can lose prose in exchange. This file is read in full on every request, so its length is a cost paid by every task.
- Write every text without Oxford commas and without em dashes, in this file as much as in documentation, code comments and UI copy. Use a comma, a colon or a second sentence where a dash is tempting.
- Name a boolean variable or parameter so it reads as a condition: start it with a verb (`isLens`, `hasPulled`, `shouldGetEntitledOnly`) or end it with an adjective (`deploymentsEnabled`, `licensingEnabled`).
- Report the typos and spelling mistakes you come across outside your change to the user instead of fixing them (see Branches).
- Update `website/src/content/docs/docs/self-hosting/configuration.mdx` in the same change whenever you add, remove or change an environment variable in `internal/env/env.go`, including its default, whether it is required and the values it accepts.
- Run `mise run build:helm-schema` after every change to `deploy/charts/distr/values.yaml`, since CI rejects a stale `values.schema.json`. Annotate a value with `# @schema` where the type inferred from the default is too narrow, an IntOrString field or an override a user sets to null being the cases, and render every file under `deploy/charts/distr/examples/` to confirm the schema still accepts them.
- Use the GitHub CLI (`gh`) rather than the web interface to fetch data from GitHub.
- Write shell for anything from a one-off command to a checked-in script (like `hack/validate-migrations.sh`), and Node once a task outgrows shell (like `hack/controller-changelog.mjs`). Write a tool that builds or generates release artifacts in Go (like `skills/build.go` and `hack/third-party-licenses`). Avoid Python and never use Perl (e.g. `perl -pi -e`). Edit files directly rather than piping them through a stream editor.

## Code Review Instructions

Follow @.github/instructions/code-review.instructions.md when performing code reviews.
