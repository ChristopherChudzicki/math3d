# 0003 — Sentry monitoring (errors + traces)

**Status:** Accepted (2026-08-21)

## Context

Math3d has no error or performance monitoring across its four deployed
surfaces — the React SPA, the Django backend, the app Cloudflare Worker (serves
the SPA, injects OG metadata), and the screenshots Cloudflare Worker. A crash
in the SPA, a 500 in the API, or a failed render in a Worker is invisible
unless a user reports it or someone is tailing logs live at the moment it
happens.

The Sentry account is a Sponsored Business plan (5M errors, 1B spans per
month). At math3d's traffic that quota is not a constraint, so no sampling
design is needed.

## Decision

**Four Sentry projects, four DSNs** — one per surface, for separate issue
streams and alert rules.

**Production only.** Dev, CI, and tests leave the DSN unset, and both surfaces
guard `init()` on the DSN rather than relying on an SDK's no-op state. No
`if (PROD)` branching.

**Full tracing.** The SPA sets `tracesSampleRate: 1`; Django reads
`SENTRY_TRACES_SAMPLE_RATE`, which defaults to 1.0, so the backend can be
dialed back by config alone.

**No PII, no user identification.** Both SDKs set data collection explicitly,
since their defaults collect user info, cookies, headers and bodies. The SPA sets
`dataCollection: { userInfo: false }`, which stops IP inference, and
`attachStacktrace: false`, so an info-level `captureMessage` doesn't mark the
session errored. The other fields the browser SDK reads, `httpHeaders.request`
and `urlQueryParams`, stay at their defaults: the user agent, referrer and page
URL are sent, with sensitive-looking query values redacted. Django's
`data_collection` (`main/sentry.py`) sends no user info, cookies, request bodies
or SQL parameters, and filters IP- and identity-bearing headers and query params
and sensitive frame locals. No `set_user` / `setUser` code on any surface.
The one per-client value is on the count of refused scene saves
(`scenes/throttle.py`): a hash of the IP, keyed by the server's secret and
different every day, so refusals can be counted per address within a day.

**Source maps are uploaded to Sentry _and_ served publicly.** Math3d is open
source, and public maps make browser devtools match what Sentry shows. Upload
uses Sentry's web API, not the DSN — the DSN is a runtime ingest credential and
the Vite plugin has no DSN option at all — so the build needs its own
credentials. `SENTRY_ORG_TOKEN` must be an _organization_ auth token (`sntrys_`),
which carries its own org; that is why only `SENTRY_PROJECT` accompanies it. The
build rejects any other token type rather than letting the plugin skip the
upload with a warning.

Scope `SENTRY_ORG_TOKEN` to the repository or to the `production` GitHub
Environment only: `deploy-reusable.yml`'s build job binds
`environment: ${{ inputs.environment }}`, which puts that environment's secrets
in scope — this is how the existing environment-scoped AWS and Heroku secrets
resolve. A token scoped to `rc` would therefore reach rc builds and upload rc
source maps into the production project, despite `release-rc.yml` deliberately
not forwarding it.

**DSNs are deploy-injected, never committed.** The SPA's arrives as a
build-time `VITE_` var, Django's is a Heroku config var, and the Workers take
theirs via `wrangler deploy --var` — matching the existing convention for
`API_BASE` / `SITE_ORIGIN` / `FRAME_ORIGIN`. No DSN enters the repo. The
screenshots Worker's is the GitHub Actions variable `SCREENSHOTS_SENTRY_DSN`.

**The screenshots Worker reports errors only, with no traces.** It answers
`POST /render` before rendering, so a trace would time the reply, not the render.
Its SDK sends no user info, cookies, headers, bodies or stack-frame variables.
It has no guard on the DSN: `withSentry` wraps the handler either way, and without
one the SDK sends nothing.

**Two-phase rollout.** Phase 1 covers the SPA and Django — the surfaces
carrying the real bugs (math evaluation, scene loading, auth), and each
deploys independently of the Workers. Phase 2 covers the two Workers, as a
separate PR with its own `wrangler dev` validation and revert: a Worker that
uploads with only a warning can still fail to start and 500 every request,
including the app Worker fronting all navigations, so that change ships in
isolation.

## Consequences

- Traces are per-surface, not stitched across the frontend↔backend boundary.
  Stitching would require adding `sentry-trace` and `baggage` to
  `CORS_ALLOW_HEADERS`, turning today's simple GETs into preflighted ones —
  and the preflight cache is keyed on the full URL, not the route pattern, so
  every distinct scene key would cost an extra round trip on the first-render
  path. `traceparent` doesn't avoid this either: it isn't on the fixed
  CORS-safelisted header set, and whatwg/fetch#911 (the proposal to add it)
  is still open. Both surfaces still report their own errors and performance
  data; what's lost is a single linked frontend→backend waterfall.
- Anonymous traffic has no "users affected" count, since no user identity is
  attached to events.
- With user info off, the SDKs attach no IP, but whether Sentry's server
  stores the connection's IP is a per-project dashboard toggle ("Prevent
  Storing of IP Addresses"), left as an optional follow-up.
- Malformed `SENTRY_DSN` fails the same way any other bad config value does.
  `sentry_sdk.init()` runs at `settings.py` import time, so an unvalidated typo
  would already fail the boot — with a raw `BadDsn`. `EnvConfig` validating it
  first buys a uniform `ImproperlyConfigured` naming the field, not an earlier
  failure.

## Alternatives considered

- **A shared `@math3d/sentry` package:** three SDKs (`@sentry/react`,
  `sentry-sdk[django]`, `@sentry/cloudflare` — the two Workers share the
  Cloudflare SDK but count as separate surfaces) across four surfaces with
  different risk profiles give a shared wrapper little to abstract. Rejected.
- **Stitch frontend and backend traces now:** the cost (an extra round trip
  before every new scene load) is paid on every request; the benefit (a
  linked waterfall) matters only once backend latency itself is the thing
  under investigation, which it isn't today — the backend is a thin CRUD API
  and most interesting latency is client-side. Deferred, not rejected.
- **Ship all four surfaces in one PR:** couples the two lower-risk surfaces to
  a Worker change that can take the whole site down if it fails to start.
  Rejected in favor of the two-phase split.
