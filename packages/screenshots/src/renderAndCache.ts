import * as Sentry from "@sentry/cloudflare";
import type { Env } from "./env";
import { sceneImageKey } from "./keys";
import { renderScene as defaultRenderScene, withTimeout } from "./render";

// Cloudflare cancels waitUntil work 30s after the response, and a render
// cancelled that way reports nothing, so give up first. RENDER_DEADLINE_MS is
// shorter still: it doesn't cover starting or closing the browser.
const REPORT_DEADLINE_MS = 25_000;

type Renderer = (
  env: Env,
  key: string,
  deadlineMs: number,
) => Promise<Uint8Array>;

/**
 * Render {key} and cache the PNG in R2, tagged with the `version` the backend
 * asked for. Structurally never throws (safe for ctx.waitUntil): the whole body
 * is wrapped so no awaited call escapes. The backend only nudges scenes it
 * persisted, so there is no existence gate and no per-key lock (both were
 * crawler-race machinery, deleted in ADR-0002). `render` is injected for
 * testability. Report every failure — this runs fire-and-forget, so a silent
 * one is why an image would "just never appear".
 */
export const renderAndCache = async (
  env: Env,
  key: string,
  version?: string,
  render: Renderer = defaultRenderScene,
): Promise<void> => {
  try {
    const png = await withTimeout(REPORT_DEADLINE_MS, () =>
      render(env, key, env.RENDER_DEADLINE_MS),
    );
    await env.SCREENSHOTS_BUCKET.put(sceneImageKey(key), png, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: {
        renderedAt: new Date().toISOString(),
        ...(version === undefined ? {} : { version }),
      },
    });
  } catch (err) {
    // In the text because Workers Logs prints a logged Error's stack without its
    // message.
    // eslint-disable-next-line no-console
    console.error(`renderAndCache failed for key=${key}: ${String(err)}`, err);
    Sentry.captureException(err, { tags: { sceneKey: key } });
  }
};
