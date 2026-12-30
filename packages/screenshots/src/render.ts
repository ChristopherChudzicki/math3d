import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./env";
import { sceneFrameUrl } from "./keys";

// A scene that can't draw sets data-scene-error instead of data-scene-ready.
const SETTLED_SELECTOR = '[data-scene-ready="true"], [data-scene-error]';
const NAV_TIMEOUT_MS = 15_000; // page-load nav bound; RENDER_DEADLINE_MS is authoritative
// data-scene-ready is the renderer's own settle heuristic, not a paint guarantee —
// give it headroom, but keep it below RENDER_DEADLINE_MS (the authoritative bound
// that closes the browser). Ordering: RENDER_DEADLINE_MS > READY_TIMEOUT_MS.
const READY_TIMEOUT_MS = 18_000;

/** Rejects if `fn` outlives the deadline. It does not stop `fn`. */
export const withTimeout = async <T>(
  deadlineMs: number,
  fn: () => Promise<T>,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`deadline of ${deadlineMs}ms passed`)),
      deadlineMs,
    );
  });
  try {
    return await Promise.race([fn(), deadline]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Render {FRAME_ORIGIN}/app/frame/{key} to a 1200x630 PNG. Waits for
 * data-scene-ready, failing at once on data-scene-error. Launch/close per render
 * for v1 simplicity; browser reuse is a roadmap optimization. Throws on any
 * failure — the caller swallows.
 *
 * v1 framing decision: render at 1200x630, deviceScaleFactor 1 — exactly the
 * dimensions declared in index.html's og:image:width/height. The scene uses its
 * own saved camera; auto-framing and hi-DPI (2x, matching the default card's
 * crispness) are deferred polish, NOT v1.
 *
 * No credentials: a fresh puppeteer context navigates a bare same-origin URL, so
 * the browser sends no cookies/headers — it renders only what an anonymous
 * viewer sees (anonymous scenes are immutable, so no version-busting vector).
 *
 * `deadlineMs` (RENDER_DEADLINE_MS) bounds the whole page-work body via
 * `withTimeout`; `browser.close()` in `finally` closes at ~deadlineMs, aborting a
 * hung op.
 *
 * `launch` is a defaulted test-only injection seam (close-on-timeout can be
 * asserted with a fake browser); production uses `puppeteer.launch`.
 */
export const renderScene = async (
  env: Env,
  key: string,
  deadlineMs: number,
  launch: typeof puppeteer.launch = puppeteer.launch,
): Promise<Uint8Array> => {
  // Only lab sessions, which Cloudflare calls experimental, have WebGL:
  // https://developers.cloudflare.com/browser-run/features/lab/
  //
  // Pass only `fetch`: for lab sessions puppeteer calls `binding.launch` if it is
  // a function, which every property of an RPC binding appears to be, and
  // `wrangler dev`'s binding doesn't implement it. Over `fetch`, local and
  // production renders send the same requests.
  const browser = await launch(
    { fetch: (input, init) => env.BROWSER.fetch(input, init) },
    { lab: true },
  );
  try {
    return await withTimeout(deadlineMs, async () => {
      const page = await browser.newPage();
      await page.setViewport({
        width: 1200,
        height: 630,
        deviceScaleFactor: 1,
      });
      await page.goto(sceneFrameUrl(env, key), {
        waitUntil: "networkidle0",
        timeout: NAV_TIMEOUT_MS,
      });
      const scene = await page.waitForSelector(SETTLED_SELECTOR, {
        timeout: READY_TIMEOUT_MS,
      });
      const error = await scene?.evaluate((el) =>
        el.getAttribute("data-scene-error"),
      );
      if (error) throw new Error(`scene error: ${error}`);
      return page.screenshot({ type: "png" });
    });
  } finally {
    await browser.close(); // runs on timeout too → closes at ~deadlineMs, aborting the hung op
  }
};
