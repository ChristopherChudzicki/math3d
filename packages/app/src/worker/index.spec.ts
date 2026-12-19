import { afterEach, expect, it, vi } from "vitest";
import worker from ".";

const DEFAULT_TITLE = "Math3d: Online 3d Graphing Calculator";
const DEFAULT_ALT = "Math3d — interactive 3D graphing calculator";
const DEFAULT_OG_IMAGE = "https://next.math3d.org/og/default.png";

const SHELL_HTML = `<!doctype html><html><head>
<title>${DEFAULT_TITLE}</title>
<meta property="og:title" content="${DEFAULT_TITLE}" />
<meta name="twitter:title" content="${DEFAULT_TITLE}" />
<meta property="og:url" content="https://next.math3d.org/" />
<link rel="canonical" href="https://next.math3d.org/" />
<meta property="og:description" content="site tagline" />
<meta name="default-title" content="${DEFAULT_TITLE}" />
<meta property="og:image" content="${DEFAULT_OG_IMAGE}" />
<meta property="og:image:alt" content="${DEFAULT_ALT}" />
<meta name="twitter:image" content="${DEFAULT_OG_IMAGE}" />
<meta name="twitter:image:alt" content="${DEFAULT_ALT}" />
</head><body></body></html>`;

const SHELL_ETAG = '"shell"';
// The _headers file adds the policy to the shell; responses built from it must
// keep it.
const SHELL_CSP = "default-src 'self'";

const makeEnv = () => ({
  ASSETS: {
    // Like Static Assets with not_found_handling "none": only "/" is the shell,
    // and a request naming its ETag gets a 304.
    fetch: vi.fn(async (req: Request) => {
      if (new URL(req.url).pathname !== "/") {
        return new Response("Not found", { status: 404 });
      }
      if (req.headers.get("If-None-Match") === SHELL_ETAG) {
        return new Response(null, { status: 304 });
      }
      return new Response(SHELL_HTML, {
        headers: {
          "content-type": "text/html",
          ETag: SHELL_ETAG,
          "Content-Security-Policy": SHELL_CSP,
        },
      });
    }),
  },
  API_BASE: "https://api.example.test",
  // Deliberately distinct from the request host below, so tests pin that og:url
  // is built from SITE_ORIGIN, not the incoming request URL.
  SITE_ORIGIN: "https://og.math3d.test",
});

/** Stub the global fetch the Worker uses for the /meta/ lookup. */
const stubMeta = (init: ResponseInit, body?: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      body === undefined
        ? new Response("not json", init)
        : new Response(JSON.stringify(body), {
            headers: { "content-type": "application/json" },
            ...init,
          }),
    ),
  );

const call = (
  path: string,
  env: ReturnType<typeof makeEnv>,
  headers: Record<string, string> = {},
) =>
  worker.fetch(
    new Request(`https://next.math3d.org${path}`, {
      headers: {
        "Sec-Fetch-Mode": "navigate",
        cookie: "sessionid=secret",
        ...headers,
      },
    }),
    env as unknown as never,
  );

const tags = async (res: Response) => {
  const html = await res.text();
  const g = (re: RegExp) => html.match(re)?.[1] ?? null;
  return {
    raw: html,
    title: g(/<title>([^<]*)<\/title>/),
    ogTitle: g(/property="og:title" content="([^"]*)"/),
    twitterTitle: g(/name="twitter:title" content="([^"]*)"/),
    ogUrl: g(/property="og:url" content="([^"]*)"/),
    canonical: g(/rel="canonical" href="([^"]*)"/),
    ogDesc: g(/property="og:description" content="([^"]*)"/),
    defaultTitle: g(/name="default-title" content="([^"]*)"/),
    ogImage: g(/property="og:image" content="([^"]*)"/),
    twitterImage: g(/name="twitter:image" content="([^"]*)"/),
    ogImageAlt: g(/property="og:image:alt" content="([^"]*)"/),
    twitterImageAlt: g(/name="twitter:image:alt" content="([^"]*)"/),
  };
};

afterEach(() => vi.restoreAllMocks());

it("rewrites the title tags on a titled scene", async () => {
  stubMeta({ status: 200 }, { title: "My Torus" });
  const t = await tags(await call("/abc123", makeEnv()));
  expect(t.title).toBe("My Torus | Math3d");
  expect(t.ogTitle).toBe("My Torus");
  expect(t.twitterTitle).toBe("My Torus");
  expect(t.ogUrl).toBe("https://og.math3d.test/abc123");
  expect(t.canonical).toBe("https://og.math3d.test/abc123");
  // left at their index.html defaults:
  expect(t.ogDesc).toBe("site tagline");
  expect(t.defaultTitle).toBe(DEFAULT_TITLE);
});

it("marks a scene the API says isn't indexable noindex, keeping its canonical link", async () => {
  stubMeta({ status: 200 }, { title: "My Torus", indexable: false });
  const res = await call("/abc123", makeEnv());
  expect(res.headers.get("x-robots-tag")).toBe("noindex");
  const t = await tags(res);
  expect(t.canonical).toBe("https://og.math3d.test/abc123");
  expect(t.ogUrl).toBe("https://og.math3d.test/abc123");
});

it.each([
  ["indexable", { title: "My Torus", indexable: true }],
  // An API that predates the field.
  ["unmarked", { title: "My Torus" }],
])("leaves a %s scene indexable", async (_, body) => {
  stubMeta({ status: 200 }, body);
  const res = await call("/abc123", makeEnv());
  expect(res.headers.get("x-robots-tag")).toBeNull();
  expect((await tags(res)).title).toBe("My Torus | Math3d");
});

it("overrides Cache-Control so intermediaries don't cache per-scene HTML", async () => {
  stubMeta({ status: 200 }, { title: "My Torus" });
  const res = await call("/abc123", makeEnv());
  expect(res.headers.get("cache-control")).toContain("private");
});

it("keeps the shell's default title for an untitled scene but still rewrites og:url", async () => {
  // That whitespace also counts as untitled is the shared helper's job, pinned
  // in sceneTitle.spec.ts. Here the Worker leaves the shell's rich defaults for
  // the title tags but still points og:url at this scene's canonical URL.
  stubMeta({ status: 200 }, { title: "" });
  const t = await tags(await call("/abc123", makeEnv()));
  expect(t.title).toBe(DEFAULT_TITLE);
  expect(t.ogTitle).toBe(DEFAULT_TITLE);
  expect(t.ogUrl).toBe("https://og.math3d.test/abc123");
  expect(t.canonical).toBe("https://og.math3d.test/abc123");
});

it("escapes a hostile title (no tag/attribute breakout)", async () => {
  stubMeta({ status: 200 }, { title: '"><img src=x onerror=alert(1)>' });
  const res = await call("/abc123", makeEnv());
  // Re-parse the output. A successful breakout — from the <title> inner content
  // or an og:title/twitter:title attribute value — would introduce a real <img>
  // element. HTMLRewriter matches only actual elements, never escaped text or
  // quoted attribute values, so any match here means escaping failed.
  let imgElements = 0;
  await new HTMLRewriter()
    .on("img", {
      element() {
        imgElements += 1;
      },
    })
    .transform(res)
    .text();
  expect(imgElements).toBe(0);
});

it("names the help page and points its canonical link at it", async () => {
  const res = await call("/app/help/reference/?overlay=scenes", makeEnv(), {
    "If-None-Match": SHELL_ETAG,
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("x-robots-tag")).toBeNull();
  const t = await tags(res);
  expect(t.title).toBe("Function Reference | Math3d");
  expect(t.ogTitle).toBe("Function Reference");
  expect(t.twitterTitle).toBe("Function Reference");
  expect(t.ogUrl).toBe("https://og.math3d.test/app/help/reference");
  expect(t.canonical).toBe("https://og.math3d.test/app/help/reference");
  expect(res.headers.get("etag")).toBeNull();
});

it("names the privacy page and leaves it indexable", async () => {
  const res = await call("/app/privacy", makeEnv());
  expect(res.status).toBe(200);
  expect(res.headers.get("x-robots-tag")).toBeNull();
  const t = await tags(res);
  expect(t.title).toBe("Privacy | Math3d");
  expect(t.canonical).toBe("https://og.math3d.test/app/privacy");
});

it("points a scene's canonical link at its key alone, with no trailing slash or query", async () => {
  stubMeta({ status: 200 }, { title: "My Torus" });
  const t = await tags(await call("/abc123/?controls=0", makeEnv()));
  expect(t.canonical).toBe("https://og.math3d.test/abc123");
  expect(t.ogUrl).toBe("https://og.math3d.test/abc123");
});

it.each(["/app/frame/abc123", "/app/sign-in-error"])(
  "serves %s as noindex with no canonical link, without a lookup",
  async (path) => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const res = await call(path, makeEnv(), { "If-None-Match": SHELL_ETAG });
    expect(spy).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("etag")).toBeNull();
    const t = await tags(res);
    expect(t.canonical).toBeNull();
    expect(t.ogUrl).toBeNull();
    expect(t.title).toBe(DEFAULT_TITLE);
  },
);

it.each([
  ["matches no route", "/app/nope"],
  ["isn't a valid scene key", "/app"],
])(
  "404s, with the shell, a path that %s, without a lookup",
  async (_label, path) => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const res = await call(path, makeEnv(), { "If-None-Match": SHELL_ETAG });
    expect(spy).not.toHaveBeenCalled();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toContain("private");
    const t = await tags(res);
    expect(t.title).toBe(DEFAULT_TITLE);
    expect(t.canonical).toBeNull();
    expect(t.ogUrl).toBeNull();
  },
);

it("404s a missing /assets/ file instead of serving the shell", async () => {
  const env = makeEnv();
  const res = await call("/assets/index-old.js", env);
  expect(res.status).toBe(404);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(env.ASSETS.fetch).not.toHaveBeenCalled();
});

it.each([
  ["the API's own 404", 404, 404, { detail: "Not Found" }],
  // A wrong API_BASE: a 404 that says nothing about the scene.
  ["an HTML 404", 200, 404, undefined],
  ["a JSON 404 that isn't django-ninja's", 200, 404, { error: "x" }],
  ["a malformed 200 body", 200, 200, undefined],
  ["a missing title field", 200, 200, { notTitle: 1 }],
])(
  "answers a lookup giving %s with status %i and default tags",
  async (_label, status, lookupStatus, body) => {
    stubMeta({ status: lookupStatus }, body);
    const res = await call("/abc123", makeEnv());
    expect(res.status).toBe(status);
    const t = await tags(res);
    expect(t.title).toBe(DEFAULT_TITLE);
    expect(t.ogTitle).toBe(DEFAULT_TITLE);
    // A missing scene has no canonical; one whose lookup failed keeps its own.
    expect(t.canonical).toBe(
      status === 404 ? null : "https://og.math3d.test/abc123",
    );
  },
);

it("lets a client revalidate the home page at a path no asset matches (//)", async () => {
  const res = await call("//", makeEnv(), { "If-None-Match": SHELL_ETAG });
  expect(res.status).toBe(304);
});

it("answers other methods 405 without a lookup", async () => {
  const spy = vi.fn();
  vi.stubGlobal("fetch", spy);
  const res = await worker.fetch(
    new Request("https://next.math3d.org/abc123", { method: "POST" }),
    makeEnv() as unknown as never,
  );
  expect(res.status).toBe(405);
  expect(res.headers.get("allow")).toBe("GET, HEAD");
  expect(spy).not.toHaveBeenCalled();
});

it("serves a HEAD request for a titled scene", async () => {
  stubMeta({ status: 200 }, { title: "My Torus" });
  const res = await worker.fetch(
    new Request("https://next.math3d.org/abc123", { method: "HEAD" }),
    makeEnv() as unknown as never,
  );
  expect(res.status).toBe(200);
});

it("404s a missing scene for a client revalidating the shell's ETag", async () => {
  stubMeta({ status: 404 }, { detail: "Not Found" });
  const res = await call("/abc123", makeEnv(), { "If-None-Match": SHELL_ETAG });
  expect(res.status).toBe(404);
  expect(res.headers.get("cache-control")).toContain("private");
  expect(res.headers.get("etag")).toBeNull();
  expect(await res.text()).toContain(`<title>${DEFAULT_TITLE}</title>`);
});

it("fails open AND marks the response private when the /meta/ fetch rejects", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("network down");
    }),
  );
  const res = await call("/abc123", makeEnv());
  expect(res.status).toBe(200);
  // A transient backend failure must not let a titleless generic shell be
  // cached by a shared intermediary under this scene's URL.
  expect(res.headers.get("cache-control")).toContain("private");
  expect(res.headers.get("x-robots-tag")).toBeNull();
  expect((await tags(res)).title).toBe(DEFAULT_TITLE);
});

it("fetches /meta/ with a bare URL and forwards no request headers/cookies", async () => {
  const spy = vi.fn(
    async () =>
      new Response(JSON.stringify({ title: "X" }), {
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", spy);
  await call("/abc123", makeEnv());
  expect(spy).toHaveBeenCalledTimes(1);
  const [input, init] = spy.mock.calls[0] as unknown as [string, RequestInit?];
  expect(input).toBe("https://api.example.test/v1/scenes/abc123/meta/");
  expect(init?.headers).toBeUndefined();
});

it("rewrites og:image/twitter:image + both alts when SCREENSHOTS_ORIGIN is set", async () => {
  const env = {
    ...makeEnv(),
    SCREENSHOTS_ORIGIN: "https://render.math3d.test",
  };
  stubMeta({ status: 200 }, { title: "My Scene" });
  const res = await call("/abc123", env);
  const t = await tags(res);
  expect(t.ogImage).toBe(
    "https://render.math3d.test/screenshots/scene/abc123.png",
  );
  expect(t.twitterImage).toBe(
    "https://render.math3d.test/screenshots/scene/abc123.png",
  );
  expect(t.ogImageAlt).toBe("My Scene");
  expect(t.twitterImageAlt).toBe("My Scene"); // twitter alt is a plausible copy-paste miss
});

it("normalizes a trailing slash on SCREENSHOTS_ORIGIN so the image URL stays valid", async () => {
  // A stray trailing slash is the most ordinary paste error on the one
  // hand-typed rollout step; it must not double the slash and break the render
  // Worker's `^/screenshots/scene/` matcher (which would serve the default forever).
  const env = {
    ...makeEnv(),
    SCREENSHOTS_ORIGIN: "https://render.math3d.test/",
  };
  stubMeta({ status: 200 }, { title: "My Scene" });
  const t = await tags(await call("/abc123", env));
  expect(t.ogImage).toBe(
    "https://render.math3d.test/screenshots/scene/abc123.png",
  );
  expect(t.twitterImage).toBe(
    "https://render.math3d.test/screenshots/scene/abc123.png",
  );
});

it("rewrites og:image for an untitled scene but leaves the alt at the default", async () => {
  const env = {
    ...makeEnv(),
    SCREENSHOTS_ORIGIN: "https://render.math3d.test",
  };
  stubMeta({ status: 200 }, { title: "" });
  const res = await call("/abc123", env);
  const t = await tags(res);
  // Image is rewritten unconditionally; alt is title-gated (untitled → keep the
  // generic shell alt, not an empty string). Pins alt-gated-but-image-not.
  expect(t.ogImage).toBe(
    "https://render.math3d.test/screenshots/scene/abc123.png",
  );
  expect(t.ogImageAlt).toBe(DEFAULT_ALT);
  expect(t.twitterImageAlt).toBe(DEFAULT_ALT);
});

it("leaves og:image AND both alts at the static defaults for a titled scene when SCREENSHOTS_ORIGIN is unset", async () => {
  // Titled scene deliberately: the image and its alt must move together. With
  // the render Worker not configured, a titled scene must still show the static
  // default card — so its alt must stay the default too, not describe a
  // per-scene image that was never substituted (abandonability invariant).
  stubMeta({ status: 200 }, { title: "My Scene" });
  const res = await call("/abc123", makeEnv()); // no SCREENSHOTS_ORIGIN
  const t = await tags(res);
  expect(t.ogImage).toBe(DEFAULT_OG_IMAGE); // unchanged static default from SHELL_HTML
  expect(t.ogImageAlt).toBe(DEFAULT_ALT);
  expect(t.twitterImageAlt).toBe(DEFAULT_ALT);
  // Title tags still rewrite — those are pass-1 behavior, ungated by the origin.
  expect(t.ogTitle).toBe("My Scene");
});

it.each([
  ["a path no route matches", "/app/nope", null],
  ["a missing scene", "/abc123", [404, { detail: "Not Found" }]],
  ["a rewritten scene", "/abc123", [200, { title: "My Torus" }]],
] as const)(
  "keeps the shell's Content-Security-Policy on %s",
  async (_label, path, lookup) => {
    if (lookup) stubMeta({ status: lookup[0] }, lookup[1]);
    const res = await call(path, makeEnv());
    expect(res.headers.get("content-security-policy")).toBe(SHELL_CSP);
  },
);

it("names both sitemaps on the site's origin in robots.txt", async () => {
  // A trailing slash on SITE_ORIGIN must not double the sitemaps' slashes.
  const env = { ...makeEnv(), SITE_ORIGIN: "https://og.math3d.test/" };
  const res = await call("/robots.txt", env);
  expect(res.headers.get("content-type")).toContain("text/plain");
  const text = await res.text();
  expect(text).toContain("User-agent: *\nDisallow:\n");
  expect(text.match(/^Sitemap: .*$/gm)).toEqual([
    "Sitemap: https://og.math3d.test/sitemap-pages.xml",
    "Sitemap: https://og.math3d.test/sitemap-scenes.xml",
  ]);
});

it("lists the indexable pages, and not the noindex ones, in the pages sitemap", async () => {
  const res = await call("/sitemap-pages.xml", makeEnv());
  expect(res.headers.get("content-type")).toContain("application/xml");
  const locs = [...(await res.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map(
    (m) => m[1],
  );
  expect(locs).toEqual([
    "https://og.math3d.test/",
    "https://og.math3d.test/app/help/reference",
    "https://og.math3d.test/app/privacy",
  ]);
});

it.each([
  ["index", "/sitemap-scenes.xml"],
  ["pages", "/sitemap-scenes-pages.xml?p=2"],
])(
  "passes the API's scene sitemap %s through, fetched by bare URL",
  async (_, path) => {
    const xml =
      "<urlset><url><loc>https://og.math3d.test/k</loc></url></urlset>";
    const spy = vi.fn(
      async () =>
        new Response(xml, {
          headers: {
            "content-type": "application/xml",
            "last-modified": "Thu, 02 Jan 2020 00:00:00 GMT",
            "set-cookie": "csrftoken=x",
          },
        }),
    );
    vi.stubGlobal("fetch", spy);
    const res = await call(path, makeEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/xml");
    expect(res.headers.get("last-modified")).toBe(
      "Thu, 02 Jan 2020 00:00:00 GMT",
    );
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.text()).toBe(xml);
    const [input, init] = spy.mock.calls[0] as unknown as [
      string,
      RequestInit?,
    ];
    expect(input).toBe(`https://api.example.test${path}`);
    expect(init?.headers).toBeUndefined();
  },
);

it.each([
  [
    "can't be fetched",
    async () => {
      throw new Error("network down");
    },
  ],
  ["answers an error", async () => new Response("<html>", { status: 404 })],
])("answers 503 when the API's scene sitemap %s", async (_, api) => {
  vi.stubGlobal("fetch", vi.fn(api));
  const res = await call("/sitemap-scenes.xml", makeEnv());
  expect(res.status).toBe(503);
  expect(res.headers.get("retry-after")).not.toBeNull();
  // Not cacheable, so an intermediary can't keep serving the outage.
  expect(res.headers.get("cache-control")).toBe("no-store");
});
