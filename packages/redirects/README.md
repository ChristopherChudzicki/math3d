# redirects

Cloudflare Worker that redirects `math3d.org` and `next.math3d.org` to
`www.math3d.org`. Why, and the order of the cutover:
[ADR-0011](../../docs/adr/0011-www-canonical-host.md).

**No workflow deploys it.** `yarn workspace redirects run deploy` does. That
starts the `next.math3d.org` redirect, so run it only once `www.math3d.org`
serves this app.

- **`math3d.org`** switches to the Worker when you disable (don't delete) the
  Cloudflare redirect rule that sends it to `www`: that rule runs first.
  `curl -I https://math3d.org/` then shows a `301`.
- **DNS:** the routes need the proxied DNS records both hosts have. Keep
  `next.math3d.org` attached to the app's Worker as a Custom Domain; the route
  runs first. If it is attached with a route instead, this deploy fails, because
  two Workers can't share a route.
- **To stop a redirect:** delete that host's route in the Cloudflare dashboard,
  and from `wrangler.jsonc`, or the next deploy restores it. For `math3d.org`,
  enable the redirect rule again first. Browsers can keep redirecting for up to
  an hour.
