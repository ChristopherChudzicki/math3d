# redirects

Cloudflare Worker that redirects `math3d.org` and `next.math3d.org` to
`www.math3d.org`. Why, and the order of the cutover:
[ADR-0011](../../docs/adr/0011-www-canonical-host.md).

**No workflow deploys it.** `yarn workspace redirects run deploy` does, and it
starts both redirects at once, so run it only once `www.math3d.org` serves this
app.

- **DNS:** the routes need the proxied DNS records both hosts have. Keep
  `next.math3d.org` attached to the app's Worker; the route runs first.
- **After the first deploy:** disable (don't delete) the Cloudflare redirect rule
  that sends `math3d.org` to `www`. Until then the rule answers, not the Worker:
  `curl -I https://math3d.org/` shows a `301` once the Worker does.
- **To stop a redirect:** delete that host's route in the Cloudflare dashboard,
  and from `wrangler.jsonc`, or the next deploy restores it. For `math3d.org`,
  enable the redirect rule again first.
- **Once the cutover has settled:** raise the lifetime for `next.math3d.org` to
  30 days (`src/index.ts`).
