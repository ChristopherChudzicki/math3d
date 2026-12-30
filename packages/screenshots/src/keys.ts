import type { Env } from "./env";

/**
 * The charset of Django's `SCENE_KEY_PATTERN` (webserver/scenes/models.py), the
 * authority for scene keys; the app Worker (packages/app/src/worker/index.ts)
 * has the same copy. Copied deliberately to keep this package dependency-free
 * and independently abandonable. Matching keys are URL-safe tokens, so they go
 * into R2 object names and the frame URL unescaped. Not an abuse control: a
 * well-formed unknown key costs the same R2 read.
 */
export const KEY_RE = /^[A-Za-z0-9_-]{2,80}$/;

/**
 * A render version from the backend (an ISO timestamp today). Stored as R2
 * custom metadata, so kept short and printable; the Worker only compares it.
 */
export const VERSION_RE = /^[\x21-\x7e]{1,64}$/;

export const sceneImageKey = (key: string): string =>
  `screenshots/scene/${key}.png`;

/** Parse "/screenshots/scene/{key}.png" → validated key, else null. */
export const sceneImagePathToKey = (pathname: string): string | null => {
  const m = /^\/screenshots\/scene\/([^/]+)\.png$/.exec(pathname);
  if (m === null) return null;
  const key = m[1];
  return KEY_RE.test(key) ? key : null;
};

export const sceneFrameUrl = (
  env: Pick<Env, "FRAME_ORIGIN">,
  key: string,
): string => `${env.FRAME_ORIGIN}/app/frame/${key}`;
