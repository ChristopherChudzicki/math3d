/**
 * The app's edge Worker: crawler-facing metadata and the SPA fallback.
 *
 * Runs for requests that match no static asset. For a single-segment scene-key
 * navigation it looks up the scene title via the read-only
 * `GET /scenes/{key}/meta/` endpoint and rewrites a fixed set of <head> tags in
 * the SPA shell via HTMLRewriter. The shell's canonical link and og:url name
 * the home page, so it points them at each page's own path, or removes them
 * where the page must not be indexed (a 404, frame, sign-in-error). It also
 * rewrites og:image/twitter:image (plus their alt text) to point at a
 * per-scene render, gated on the SCREENSHOTS_ORIGIN env var — unset, the
 * shell's static default card is left untouched. It is also the SPA
 * fallback: any other path gets the shell, with status 404 where the SPA
 * renders not-found (no route matches, an invalid key, or a key the API
 * doesn't know), and /assets/ misses get a plain 404. It answers /robots.txt
 * and the two sitemaps it names: the indexable pages (home and FIXED_PAGES'
 * named ones), which it writes, and the API's index of indexable scenes and
 * its pages, which it passes through so every sitemap is on the site's own
 * host. A scene the API says isn't indexable gets noindex. The SPA never
 * reads anything this injects — it's crawler-facing metadata only
 * (abandonability invariant).
 * Dropping the Worker means setting `not_found_handling` back to
 * "single-page-application", removing the shell's canonical link, which would
 * otherwise name home on every page, and restoring a static robots.txt.
 *
 * Design: docs/superpowers/specs/2026-07-11-og-metadata-worker-design.md
 */
import { HELP_REFERENCE_NAME, PRIVACY_NAME } from "../config/pageTitle";
import { SCENE_KEY_PATTERN } from "../config/sceneKey";
import { sceneDisplayName, tabTitle } from "../store/scene/sceneTitle";
import { matchRoute, type RouteMatch } from "./routes";

interface Env {
  ASSETS: Fetcher;
  API_BASE: string;
  SITE_ORIGIN: string;
  /** Origin of the dedicated render Worker. Unset → no per-scene og:image
   * rewrite (static default card). This var is the entire abandon switch. */
  SCREENSHOTS_ORIGIN?: string;
}

const META_TIMEOUT_MS = 800;
const SITEMAP_TIMEOUT_MS = 5000;

/** django-ninja's JSON 404, which the meta endpoint sends for an unknown key.
 * Any other 404 (e.g. a wrong API_BASE) says nothing about the scene. */
const isNinjaNotFound = async (res: Response): Promise<boolean> => {
  if (res.status !== 404) return false;
  const body: unknown = await res.json().catch(() => null);
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as { detail?: unknown }).detail === "string"
  );
};

/**
 * Read-only title lookup: the status a scene URL answers with, the title to
 * rewrite the shell with, if any (possibly ""), and whether to send noindex:
 * only when the body says `indexable: false`. 404 only when the endpoint says
 * the scene doesn't exist; any other failure — another status, a malformed
 * body, a timeout, a network error — is 200 with no title and no noindex: a
 * lookup failure must never block, error or 404 the page, nor drop an
 * indexable scene from search indexes.
 *
 * Uses a bare URL string (not the incoming request), so no cookies or headers
 * are forwarded to the public endpoint. API_BASE is the bare API origin; the
 * ninja API is mounted under /v1 (matching the generated client's paths).
 */
const lookUp = async (
  env: Env,
  key: string,
): Promise<{ status: 200 | 404; title: string | null; noindex: boolean }> => {
  const failed = { status: 200, title: null, noindex: false } as const;
  try {
    const res = await fetch(`${env.API_BASE}/v1/scenes/${key}/meta/`, {
      signal: AbortSignal.timeout(META_TIMEOUT_MS),
    });
    if (await isNinjaNotFound(res)) return { ...failed, status: 404 };
    if (!res.ok) return failed;
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null) return failed;
    const { title, indexable } = body as {
      title?: unknown;
      indexable?: unknown;
    };
    if (typeof title !== "string") return failed;
    return { status: 200, title, noindex: indexable === false };
  } catch {
    return failed;
  }
};

/** Points the canonical link and og:url at `url`. */
const atUrl = (rewriter: HTMLRewriter, url: string): HTMLRewriter =>
  rewriter
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", url);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", url);
      },
    });

/** Names the page `name`: its <title>, og:title and twitter:title. */
const named = (rewriter: HTMLRewriter, name: string): HTMLRewriter =>
  rewriter
    .on("title", {
      element(el) {
        el.setInnerContent(tabTitle(name), { html: false });
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", name);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", name);
      },
    });

/** Removes the canonical link and og:url, which name the home page. */
const withoutUrl = (shell: Response): Response =>
  new HTMLRewriter()
    .on('link[rel="canonical"], meta[property="og:url"]', {
      element(el) {
        el.remove();
      },
    })
    .transform(shell);

/**
 * Rewrite the shell's crawler-facing <head> tags for a scene. The canonical
 * link and og:url always name the scene, even when its title lookup failed.
 * The <title>/og:title/twitter:title are rewritten only for a *titled* scene;
 * an untitled (blank) scene keeps the shell's static rich defaults — matching
 * the home page and the SPA's own client-side title.
 *
 * The title is user-controlled: inject it ONLY via HTMLRewriter's escaping
 * setters (setInnerContent {html:false} / setAttribute) — never concatenate it
 * into raw HTML. All state here is request-local (no module globals).
 */
const rewriteShell = (
  shell: Response,
  rawTitle: string | null,
  key: string,
  env: Env,
): Response => {
  let rewriter = atUrl(new HTMLRewriter(), `${env.SITE_ORIGIN}/${key}`);
  if (rawTitle === null) return rewriter.transform(shell);

  const name = sceneDisplayName(rawTitle);

  // Per-scene image, gated on the render Worker's origin being configured.
  // The image itself runs for every scene key (titled or untitled — untitled
  // scenes still have geometry to render). The alt text describes that image,
  // so it is *also* gated on SCREENSHOTS_ORIGIN: with the var unset the shell's
  // static default card AND its matching default alt are both left untouched
  // (abandonability invariant — a titled scene must not get an alt describing
  // a per-scene image that was never substituted). A titled render-on scene
  // also gets a scene-specific alt; an untitled one keeps the shell default.
  if (env.SCREENSHOTS_ORIGIN) {
    // Normalize a trailing slash: this var is the one hand-typed step of the
    // rollout, and a stray slash yields `host//screenshots/scene/k.png`, which
    // the render Worker's `^/screenshots/scene/` matcher rejects — every scene
    // would serve the default forever with no render and no error anywhere
    // (finding 6).
    const renderOrigin = env.SCREENSHOTS_ORIGIN.replace(/\/+$/, "");
    const imageUrl = `${renderOrigin}/screenshots/scene/${key}.png`;
    rewriter = rewriter
      .on('meta[property="og:image"]', {
        element(el) {
          el.setAttribute("content", imageUrl);
        },
      })
      .on('meta[name="twitter:image"]', {
        element(el) {
          el.setAttribute("content", imageUrl);
        },
      });
    if (name !== null) {
      rewriter = rewriter
        .on('meta[property="og:image:alt"]', {
          element(el) {
            el.setAttribute("content", name);
          },
        })
        .on('meta[name="twitter:image:alt"]', {
          element(el) {
            el.setAttribute("content", name);
          },
        });
    }
  }

  if (name !== null) rewriter = named(rewriter, name);
  return rewriter.transform(shell);
};

/** `res` with `status` and without its ETag: a response built from the shell
 * inherits the shell's ETag, which doesn't validate the rewritten page. */
const withoutEtag = (res: Response, status = 200): Response => {
  const out = new Response(res.body, { status, headers: res.headers });
  out.headers.delete("ETag");
  return out;
};

/** `withoutEtag`, and kept out of shared caches. */
const asPrivate = (res: Response, status: number): Response => {
  const out = withoutEtag(res, status);
  out.headers.set("Cache-Control", "private, max-age=0, must-revalidate");
  return out;
};

type FixedPath = Exclude<RouteMatch["path"], "/{-$sceneKey}">;

/** Every route but a scene's: the page's name, or null for a page that must
 * not be indexed. A new route fails typecheck here until it is given an entry,
 * so a public one can't fall into noindex by default. A route with a param
 * must be null: /sitemap-pages.xml lists named pages by their route path. */
const FIXED_PAGES: {
  [P in FixedPath]: P extends `${string}$${string}` ? null : string | null;
} = {
  "/app/help/reference": HELP_REFERENCE_NAME,
  "/app/privacy": PRIVACY_NAME,
  "/app/frame/$sceneKey": null,
  "/app/sign-in-error": null,
};

/** The pages besides scenes that search engines may index. */
const INDEXED_PATHS = [
  "/",
  ...Object.entries(FIXED_PAGES)
    .filter(([, name]) => name !== null)
    .map(([path]) => path),
];

const fixedPage = (path: FixedPath, shell: Response, env: Env): Response => {
  const name = FIXED_PAGES[path];
  if (name === null) {
    const page = withoutEtag(withoutUrl(shell));
    page.headers.set("X-Robots-Tag", "noindex");
    return page;
  }
  return withoutEtag(
    named(
      atUrl(new HTMLRewriter(), `${env.SITE_ORIGIN}${path}`),
      name,
    ).transform(shell),
  );
};

/** Crawler files change only on deploy. noindex keeps the sitemaps themselves
 * out of search results. */
const crawlerFile = (body: string, contentType: string): Response =>
  new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
      "X-Robots-Tag": "noindex",
    },
  });

const robotsTxt = (env: Env): Response =>
  crawlerFile(
    [
      "User-agent: *",
      "Disallow:",
      "",
      `Sitemap: ${env.SITE_ORIGIN}/sitemap-pages.xml`,
      `Sitemap: ${env.SITE_ORIGIN}/sitemap-scenes.xml`,
      "",
    ].join("\n"),
    "text/plain; charset=utf-8",
  );

const pagesSitemap = (env: Env): Response =>
  crawlerFile(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...INDEXED_PATHS.map(
        (path) => `  <url><loc>${env.SITE_ORIGIN}${path}</loc></url>`,
      ),
      "</urlset>",
      "",
    ].join("\n"),
    "application/xml; charset=utf-8",
  );

/** The API's sitemap index of indexable scenes, or one of its pages, at the
 * same path; the API builds their URLs on the app's origin. Any failure is a
 * 503, never an error page or an empty sitemap, which a crawler would read as
 * the scenes being gone. */
const sceneSitemap = async (env: Env, url: URL): Promise<Response> => {
  const unavailable = new Response("Sitemap unavailable", {
    status: 503,
    headers: { "Retry-After": "3600", "Cache-Control": "no-store" },
  });
  try {
    // A page's query string carries its number, ?p=.
    const res = await fetch(`${env.API_BASE}${url.pathname}${url.search}`, {
      signal: AbortSignal.timeout(SITEMAP_TIMEOUT_MS),
    });
    if (!res.ok) return unavailable;
    const headers = new Headers({ "X-Robots-Tag": "noindex" });
    ["Content-Type", "Last-Modified"].forEach((name) => {
      const value = res.headers.get(name);
      if (value !== null) headers.set(name, value);
    });
    return new Response(res.body, { headers });
  } catch {
    return unavailable;
  }
};

type Handler = (env: Env, url: URL) => Response | Promise<Response>;

const CRAWLER_FILES: Partial<Record<string, Handler>> = {
  "/robots.txt": robotsTxt,
  "/sitemap-pages.xml": pagesSitemap,
  "/sitemap-scenes.xml": sceneSitemap,
  "/sitemap-scenes-pages.xml": sceneSitemap,
};

export default {
  // Static Assets invokes the Worker only for requests that match no asset
  // (wrangler.jsonc), so every request here is a miss.
  async fetch(request: Request, deployedEnv: Env): Promise<Response> {
    // A hand-typed var; a trailing slash would double every URL built on it.
    const env = {
      ...deployedEnv,
      SITE_ORIGIN: deployedEnv.SITE_ORIGIN.replace(/\/+$/, ""),
    };
    const url = new URL(request.url);
    // A missing chunk must 404 uncacheably: the shell breaks the import, and
    // ASSETS's own 404 would get _headers' immutable /assets/* rule.
    if (url.pathname.startsWith("/assets/")) {
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    // Drops the client's conditional headers, so ASSETS can't 304 a 404 or a
    // rewritten page.
    const freshShell = () =>
      env.ASSETS.fetch(
        new Request(new URL("/", url), { method: request.method }),
      );

    const notFound = async () => asPrivate(withoutUrl(await freshShell()), 404);

    // Before matchRoute, which reads each as a scene key and 404s it.
    const serveCrawlerFile = CRAWLER_FILES[url.pathname];
    if (serveCrawlerFile) return serveCrawlerFile(env, url);

    const route = matchRoute(url.pathname);
    if (route === null) return notFound();
    if (route.path !== "/{-$sceneKey}") {
      return fixedPage(route.path, await freshShell(), env);
    }
    const key = route.params.sceneKey;
    // The home page, by a path the asset lookup missed: the shell as is,
    // conditional headers included.
    if (key === undefined) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    // {-$sceneKey}.tsx's params.parse renders not-found for these.
    if (!SCENE_KEY_PATTERN.test(key)) return notFound();

    // Fetch the shell and the title in parallel so the lookup never adds its
    // full latency on top of the shell fetch.
    const [page, { status, title, noindex }] = await Promise.all([
      freshShell(),
      lookUp(env, key),
    ]);
    const res = asPrivate(
      status === 404 ? withoutUrl(page) : rewriteShell(page, title, key, env),
      status,
    );
    if (noindex) res.headers.set("X-Robots-Tag", "noindex");
    return res;
  },
};
