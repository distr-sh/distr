---
title: Creating a Personal Access Token
description: Generate secure access tokens to authenticate with Distr's Registry, API and SDK.
slug: docs/integrations/personal-access-token
sidebar:
  label: Personal Access Tokens
  order: 4
---

Integrations authenticate with Distr using an access token, no matter whether they use the Distr SDK, the registry or the API directly.
For your own work, that is a Personal Access Token (PAT). Only pulling public artifacts works without a token.

A Personal Access Token is a unique string that you generate in the Distr web interface. It is directly associated with the user who created it, and with the organization it was created in. It cannot be used to access data of other organizations of the same user.

For a pipeline or a script that should keep working when a team member leaves, use a [service account](/docs/integrations/service-accounts/) instead. It belongs to the organization, and its tokens work in the same way.

A token consists of a prefix and a second part, separated by an underscore: `distr-<prefix>_<second-part>`. The prefix identifies the token and stays the same for its whole life, while the second part is what proves that you are allowed to use it. Distr only stores a hash of that second part, which is why a token is shown to you exactly once and cannot be recovered afterwards.

Both parts use digits and letters only, and the token ends in a six character checksum of everything before it. That checksum lets Distr reject a token that was mistyped or truncated on the way, and lets a secret scanner recognize one of our tokens in a repository. Tokens issued before this format existed consist of the prefix alone and have no checksum.

## Creating a Personal Access Token

In the top right corner of the Distr web interface, click on your user icon and select **Personal Access Tokens** from the dropdown menu.
You can also directly access this page by navigating to [https://app.distr.sh/settings/access-tokens](https://app.distr.sh/settings/access-tokens) (make sure to replace `app.distr.sh` with your Distr instance URL if you selfhost).

The page lists the tokens that already exist for your user account, with a filter box above the list to find one by its label.

To create a token, click **Create token** in the top right corner. You will be prompted to enter a label, an expiry date and the [scopes](#scopes). You can leave the label and the expiry empty, but we recommend setting a descriptive label and an expiry date to keep your tokens organized and secure. At least one scope is required.

You can change the label and the scopes later on [the token's page](#a-tokens-page), but not the expiry date: moving it would change a deadline that whatever holds the token already relies on. To keep an access token alive past that date, add a second token that expires later, as described under [rotating a token](#rotating-a-token).

After you have entered the details, click **Create**. Distr generates the token and opens its page, where the token is displayed.

This is the only time the token will be shown to you. Make sure to copy it and store it in a secure place. Reloading the page or navigating away removes it from the screen for good.
Remember, anybody that has access to this token can authenticate with the Distr API on your behalf. Treat it like your password.

## Scopes

The scopes of a token decide which parts of Distr it may access. A scope names a resource and a permission, written as `<resource>:<permission>`, for example `registry:read`:

- `read` allows reading, which in the API means `GET` requests. In the registry it allows pulling.
- `write` allows reading and changing, which in the API means every request. In the registry it allows pushing and deleting as well.

A token has at most one scope per resource and no access at all to a resource it has no scope for. The [API reference](/docs/integrations/api/#api-reference) names the scope every endpoint needs in its description.

| Resource        | What it covers                                                                        |
| --------------- | ------------------------------------------------------------------------------------- |
| `applications`  | Applications and their versions                                                       |
| `partners`      | Partners                                                                              |
| `customers`     | Customers and their settings                                                          |
| `licensing`     | Entitlements, license keys and license templates                                      |
| `deployments`   | Deployments, their status, logs and metrics, and the available controller versions    |
| `registry`      | The registry with its artifacts and their pulls                                       |
| `notifications` | Alerts, update notifications and the notification history                             |
| `support`       | Support bundles                                                                       |
| `security`      | Security advisories                                                                   |
| `branding`      | The branding of the Customer Portal                                                   |
| `settings`      | The organization's settings and webhook, custom domains, custom email and custom OIDC |
| `users`         | Users and their roles                                                                 |
| `secrets`       | Secrets                                                                               |
| `files`         | Uploaded files such as images                                                         |

The form lists the resources your [role](#a-tokens-role) can use, such as `branding` only in the vendor and `settings` in a customer or partner organization only for an **Administrator**. Every resource has a **Read** checkbox, and a **Write** checkbox where your role can change something: a **Viewer** gets no **Write** column at all, only an **Administrator** can give a token `write` on `settings`, and a customer or partner organization cannot change what only the vendor manages, such as applications. Checking **Write** checks **Read** as well, and the checkboxes in the **All resources** row set a permission for every listed resource at once. Common combinations are:

- `registry:read` for a client that only pulls artifacts.
- `registry:write` and `applications:write` for a CI pipeline that pushes images and creates application versions.

A token without the `registry` scope can still pull public artifacts, like a client that is not logged in at all.

Tokens created before Distr introduced scopes were given `write` on every resource, so they keep working as before. To narrow one down, change its scopes on [its page](#a-tokens-page).

Some things cannot be done with a token at all, whatever its scopes: managing access tokens and service accounts, changing your own user settings and multi-factor authentication, listing and switching organizations, deleting the organization and managing the subscription. Sign in to the web interface for those.

## A token's role

A Personal Access Token acts under the role you have in the organization, which Distr reads on every request. If you are promoted or demoted, your tokens follow on their next request, so you do not need to revoke and reissue tokens after a role change. Tokens created while Distr still let you pick a role for them are the exception: they keep that role, capped at your own, so they follow a demotion but not a promotion. The token list shows their role. Saving the scopes of such a token removes its role, and from then on it follows yours like any other token.

The role and the scopes limit a token independently, so a request only succeeds if both allow it. A **Viewer** cannot push with any token, and an **Administrator** token with only `registry:read` cannot change anything. Use the scopes to give a token less than your role allows.

We recommend giving every automation a dedicated token with only the scopes it needs, for example a token with only `registry:read` for a CI job that only pulls artifacts from the registry.

## A token's page

Click a token in the list to open its page. It shows when the access token was created, its scopes and the tokens issued for it, each with its own prefix and the time it was created, expires and was last used. The prefix lets you tell which of your tokens a client is configured with, and only the beginning of it is shown, because a legacy token is nothing but its prefix.

An access token can have at most two tokens at a time. That second slot exists so that you can rotate without downtime, and **Add token** is unavailable while both are in use. An access token expires when the last token issued for it does, because every token that is still valid authenticates it.

The label can be changed here and is saved right away.

You can change the scopes here as well. Select what the token needs and click **Save scopes**. The change applies to every client that uses the token from its next request on, so you do not have to roll out a new token. For a token that was created with a role, the page selects only what that role allowed.

## Rotating a token

Both of an access token's two tokens can be valid at the same time, so that you can replace one without ever having a moment where nothing works. They grant exactly the same access, and two tokens of the current format also share a prefix. This is also how an access token is kept alive: the new token gets its own expiry date, and the access token stops working once both have expired.

To rotate a token:

1. Click **Add token** on the access token's page and pick the expiry date of the new one. Distr shows you the new token, which is the same prefix with a new second part. Note it down, since it is only shown once.
2. Roll it out everywhere the old one is in use. The "last used" timestamp of the old token tells you whether anything is still authenticating with it.
3. Delete the old token once its "last used" timestamp stops moving.

At least one token has to remain, so the last one cannot be deleted. Delete the whole access token instead.

## Migrating a legacy token

Tokens created before Distr split them into a prefix and a second part have no second part at all, and both the list and the token's own page mark them as **Legacy**. Such a token is its own credential, which is why Distr asks you to migrate it to the format that has one.

A legacy token keeps working while you migrate, so the steps are the same as [rotating a token](#rotating-a-token): click **Add token**, roll the new one out, then delete the legacy entry once its "last used" timestamp stops moving. Nothing breaks the moment you add the token, and the legacy one stops working only when you delete it or its expiry date passes.

A legacy token counts towards the two an access token can have, so you can add exactly one token next to it and have to delete the legacy entry before adding another.

Migrating is not optional forever: a legacy token that was issued without an expiry date was given one 90 days out when your instance introduced this format, and it stops working on that date whether or not it has been migrated by then.

A legacy token and the token that replaces it differ in the prefix they start with, because a legacy token is in the hex encoding it was issued in and the new one in the encoding the current format uses. The token's page shows the prefix per entry for exactly that reason.

## Deleting Personal Access Tokens

You can also delete tokens on the same page. Click on the trash icon next to the token you want to delete and confirm the action.

Note that any application using this token will no longer be able to authenticate with the Distr API.
