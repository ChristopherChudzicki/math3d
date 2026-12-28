/**
 * Dedicated per-scene screenshot render Worker (own workers.dev host).
 *
 * `GET /screenshots/scene/{key}.png` is a pure cache-serve: it serves the
 * cached R2 PNG on a hit, or the branded default card on a miss/invalid-key/
 * cache-read-failure. It NEVER renders or schedules a render (ADR-0002 —
 * rendering is nudged separately, by the backend, on scene create/update).
 * The endpoint never blocks on or 500s — every response returns a valid image
 * immediately, except that `?fallback=none` (scene-card thumbnails) turns the
 * default card into a 404.
 *
 * Bindings (wrangler.jsonc): BROWSER (Browser Rendering), SCREENSHOTS_BUCKET (R2
 * bucket `math3d-screenshots`). FRAME_ORIGIN is a deploy-injected var (see
 * deploy-reusable.yml). Requires the nodejs_compat compatibility flag
 * (see wrangler.jsonc).
 *
 * Wired into the app Worker (og:image) and the backend (render nudges, My Scenes
 * thumbnail URLs) via their `SCREENSHOTS_ORIGIN` vars; unset = that side is
 * dark. Design + teardown: packages/screenshots/README.md,
 * docs/superpowers/specs/2026-08-15-screenshot-cost-protection-design.md (ADR-0002,
 * generate-on-POST), building on .../2026-08-08-og-per-scene-image-design.md.
 */
import * as Sentry from "@sentry/cloudflare";
import type { Env } from "./env";
import { KEY_RE, VERSION_RE, sceneImageKey, sceneImagePathToKey } from "./keys";
import { renderAndCache } from "./renderAndCache";

const DEFAULT_IMAGE_PATH = "/og/default.png";

const serveDefault = async (env: Env): Promise<Response> => {
  const defaultUrl = `${env.FRAME_ORIGIN}${DEFAULT_IMAGE_PATH}`;
  try {
    const res = await fetch(defaultUrl, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`default image ${res.status}`);
    // Buffer the whole (small) card before responding: streaming res.body keeps
    // the 3s abort signal attached, which would error a still-streaming body and
    // hand a slow crawler a truncated 200 image/png — the exact corrupt card the
    // catch below exists to prevent, but occurring outside it.
    const body = await res.arrayBuffer();
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=60",
      },
    });
  } catch (err) {
    // This runs on EVERY miss and every invalid key. Never 500 the endpoint and
    // never stream a non-2xx body under an image/png wrapper (a corrupt card):
    // log the failure for observability, then redirect to the static default
    // so the crawler still gets a valid image.
    // eslint-disable-next-line no-console
    console.error(`serveDefault: failed to fetch ${defaultUrl}`, err);
    return Response.redirect(defaultUrl, 302);
  }
};

/** Without `v` (og:image) any hit is current; an untagged render never is. */
const isCurrentRender = (cached: R2Object, v: string | null): boolean =>
  v === null || cached.customMetadata?.version === v;

/** Short-lived, so a render that lands after a save shows on a later load. */
const serveNotFound = (): Response =>
  new Response("not found", {
    status: 404,
    headers: { "cache-control": "public, max-age=60" },
  });

const handler = {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === "/health") return new Response("ok");

    if (request.method === "POST" && pathname === "/render") {
      // Secret gate before any parsing/scheduling; fail CLOSED on an unset/empty
      // secret — otherwise the required header degenerates to a guessable
      // `Bearer undefined`/`Bearer ` and anyone could drive uncapped rendering.
      const auth = request.headers.get("authorization");
      if (!env.RENDER_SECRET || auth !== `Bearer ${env.RENDER_SECRET}`) {
        return new Response("forbidden", { status: 403 });
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        // Falls through to the 400 below.
      }
      // `?? {}`: the body may be JSON `null`.
      const { key, version } = (body ?? {}) as {
        key?: unknown;
        version?: unknown;
      };
      if (typeof key !== "string" || !KEY_RE.test(key)) {
        return new Response("bad request", { status: 400 });
      }
      // Optional: an older backend sends none.
      if (
        version !== undefined &&
        (typeof version !== "string" || !VERSION_RE.test(version))
      ) {
        return new Response("bad request", { status: 400 });
      }
      ctx.waitUntil(renderAndCache(env, key, version));
      return new Response(null, { status: 202 });
    }

    const serveMiss = async (): Promise<Response> =>
      searchParams.get("fallback") === "none"
        ? serveNotFound()
        : serveDefault(env);

    const key = sceneImagePathToKey(pathname);
    if (key === null) return serveMiss();

    let cached: R2ObjectBody | null;
    try {
      cached = await env.SCREENSHOTS_BUCKET.get(sceneImageKey(key));
    } catch (err) {
      // A cache read failing (R2 outage/throttle/5xx) is operationally
      // identical to a miss — degrade to the default card, never let it 500 out
      // of fetch.
      // eslint-disable-next-line no-console
      console.error(`cache read failed for key=${key}`, err);
      return serveMiss();
    }
    if (cached !== null) {
      // Not the requested version: its render may still be in flight, and a
      // day-long cache would pin this image to the new URL.
      const current = isCurrentRender(cached, searchParams.get("v"));
      const headers = new Headers({
        "content-type": "image/png",
        "cache-control": `public, max-age=${current ? 86400 : 60}`,
      });
      // Which render this is: a hit of another version is a 200 too, so the
      // status can't say.
      const { version, renderedAt } = cached.customMetadata ?? {};
      if (version !== undefined) headers.set("x-render-version", version);
      if (renderedAt !== undefined) headers.set("x-rendered-at", renderedAt);
      return new Response(cached.body, { status: 200, headers });
    }

    return serveMiss();
  },
};

export default Sentry.withSentry(
  // No DSN, nothing sent.
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    environment: "production",
    // The SDK collects all of these unless told not to (ADR-0003).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      stackFrameVariables: false,
    },
  }),
  handler,
);
