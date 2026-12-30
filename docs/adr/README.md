# Architecture Decision Records

Each ADR records **one** decision: its context, the choice, and its consequences.
Format is [Michael Nygard's](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
(Status / Context / Decision / Consequences), with a short _Alternatives
considered_ section where the rejected options matter.

ADRs are numbered and committed alongside the code. Statuses:

- **Proposed** — the decision is written down, but its implementation has not
  yet substantially landed on `main`. It may be revised freely, in place.
- **Accepted** — its implementation has substantially landed on `main`. From
  here its decision is **not edited**: a changed decision gets a new ADR that
  supersedes it. Corrections that leave the decision intact (a wrong fact, a
  renamed host or file) are made in place.
- **Superseded by NNNN** — replaced by a later ADR, kept for the record.
- **Rejected by NNNN** — not adopted, or withdrawn; the later ADR says why. Kept
  for the record.

| #                                                 | Title                                             | Status             |
| ------------------------------------------------- | ------------------------------------------------- | ------------------ |
| [0001](0001-server-side-scene-screenshots.md)     | Server-side scene screenshots via a render Worker | Accepted           |
| [0002](0002-browser-rendering-cost-protection.md) | Cost protection for paid-tier Browser Rendering   | Accepted           |
| [0003](0003-sentry-monitoring.md)                 | Sentry monitoring (errors + traces)               | Accepted           |
| [0004](0004-oauth-only-authentication.md)         | OAuth-only authentication                         | Accepted           |
| [0005](0005-local-google-sign-in-testing.md)      | Exercising Google sign-in in local development    | Accepted           |
| [0006](0006-base-ui-and-css-modules.md)           | Base UI + CSS Modules instead of MUI              | Accepted           |
| [0007](0007-bulletproof-react-layout.md)          | Bulletproof React layout for `packages/app/src`   | Proposed           |
| [0008](0008-usegpu-opt-in-renderer.md)            | Use.GPU as an opt-in second renderer              | Rejected by 0010   |
| [0009](0009-renderer-neutral-viewport-spec.md)    | A renderer-neutral viewport contract              | Accepted           |
| [0010](0010-three-js-default-renderer.md)         | three.js as the default renderer                  | Superseded by 0015 |
| [0011](0011-www-canonical-host.md)                | `www.math3d.org` stays the canonical host         | Proposed           |
| [0012](0012-tanstack-router.md)                   | TanStack Router instead of React Router           | Accepted           |
| [0013](0013-oauth-tokens-for-a-cli.md)            | OAuth tokens for a command-line client            | Proposed           |
| [0014](0014-grammar-for-stored-math.md)           | A grammar for stored math                         | Accepted           |
| [0015](0015-remove-mathbox.md)                    | three.js as the only renderer                     | Accepted           |
