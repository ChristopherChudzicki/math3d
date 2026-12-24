# 0013 — OAuth tokens for a command-line client

**Status:** Proposed

## Context

Anyone can post a scene anonymously, but a scene only lands in an account when the request carries a browser session. An agent such as Claude Code, or a script, has no browser session, so it cannot save a scene to its owner's account or update one later.

[ADR-0004](0004-oauth-only-authentication.md) leaves the app with no credential of its own: every sign-in goes through a provider. A personal API token minted in a settings page would be a second kind of credential, long-lived and pasted into config files.

For now this is for one person, the owner. Nothing here is advertised to users.

## Decision

**The API is its own OAuth server for one client, the CLI in `packages/cli`. The CLI signs in with the device flow ([RFC 8628](https://www.rfc-editor.org/rfc/rfc8628)) and sends a bearer token, which three scene endpoints and `GET /v1/me/` accept. Only staff accounts can use it.**

"OAuth only" still holds: a token exists only because a person signed in through a provider and approved a code in that browser session.

### The server

- **allauth's `allauth.idp.oidc`**, part of the package the app already uses for sign-in.
- **Only the device flow is mounted** (`authentication/oauth_server.py`): the code request, the approval page, the token endpoint and revocation. `allauth.idp.urls` would also mount the authorization-code flow, userinfo, logout and OpenID discovery.
- **Staff only.** The approval page refuses any other account, and so does a token's use, so clearing `is_staff` blocks all of an account's CLI sign-ins at once. It stays staff only because a shared link to the approval page can still talk someone into approving another person's code.
- **One client, `math3d-cli`, registered by a migration.** It is public (a CLI cannot keep a secret) and may request two scopes: `scenes:write`, to create and update scenes, and `scenes:read`, to list the account's scenes. Neither grants the other. Any valid token, whatever its scopes, can ask which account it signs in to.
- **Tokens are opaque and stored hashed.** An access token lasts an hour. A refresh token lasts 30 days and is replaced on each use, so a CLI stays signed in while it is used at least monthly.
- **The approval page is Django's**, on the API host, with a minimal layout of its own. It names the signed-in account and what approving grants, and says to approve only a code that `math3d auth login` just printed. Signed out, it redirects to the app's sign-in and does not come back; the person reopens the link.
- **Django's default cache is a database table.** allauth keeps a device code in the cache between the CLI's request, the browser's approval and the CLI's poll, and Django's default cache is per process, so two server processes would lose approvals.
- **The `resource` parameter (RFC 8707) is refused.** allauth answers a malformed one with a 500 and stores any other at whatever size it arrives; the CLI sends none.

### The API

| Endpoint                  | Accepts                        |
| ------------------------- | ------------------------------ |
| `POST /v1/scenes/`        | nothing, a session, or a token |
| `PATCH /v1/scenes/{key}/` | a session or a token (author)  |
| `GET /v1/me/scenes/`      | a session or a token           |
| `GET /v1/me/`             | a session or a token           |
| everything else           | as before; a token is not read |

A request whose token is unknown, expired, lacks the endpoint's scope or is not a staff account's gets `401`. It is never treated as anonymous: a CLI whose sign-in lapsed must not save a scene with no author.

### The CLI

`packages/cli`, built on [citty](https://github.com/unjs/citty) and run by Node directly: `auth login`, `auth logout`, `auth status`, `scene create <file>`, `scene update <key> <file>`, `scene list`, and `scene get <key>`, which needs no sign-in. `auth status` asks the server which account its token signs in to (`GET /v1/me/`). The CLI keeps its tokens in `~/.config/math3d/credentials.json`, readable only by your user account, and refreshes them itself. Its README has the usage.

## Consequences

- **Posted math must be in the grammar for stored math** ([ADR-0014](0014-grammar-for-stored-math.md)). The API refuses any other and rewrites nothing, so a client writes the dialect the editor does.
- **Expired tokens stay in the database** until `manage.py oidc_cleartokens` runs. Nothing schedules it.
- **A person cannot see or end their CLI sign-ins from the app.** `math3d auth logout` revokes the one on that computer, and so does signing in again there; Django admin lists the rest.
- **A sign-in has no overall time limit, and a copy of the credentials file can take it over.** Each refresh extends it 30 days. If the copy refreshes first, the original stops working and can no longer revoke it; ending it then takes deleting its tokens in Django admin; clearing `is_staff` only blocks it.
- **Anyone can ask for device codes**, which nothing throttles. Each takes two cache rows for five minutes, and past 10,000 rows the cache evicts pending codes.
- **allauth's rate limits now count across server processes**, since they use the same cache, at the cost of a database write per counted request.
- **Before the staff check is lifted:** a list of sign-ins in the app, the return trip through sign-in, and a limit on code requests.

## Alternatives considered

- **Personal access tokens.** Less to build, but a credential minted outside any provider sign-in, with a page needed to create and revoke it.
- **An MCP server.** It would need this same OAuth server underneath, with the authorization-code flow and client registration added. The CLI is the smaller first step, and an agent can run it today.
- **The authorization-code flow with a loopback redirect.** The CLI would have to run a local web server and be on the machine with the browser. The device flow also works over SSH.
