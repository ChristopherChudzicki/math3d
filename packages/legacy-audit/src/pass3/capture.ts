import { chromium, type Browser } from "@playwright/test";
import { diffImages } from "./diff.ts";
import type { Store } from "./store.ts";
import { appCommit, TARGETS, type Config } from "./targets.ts";

export const VIEWPORT = { width: 1024, height: 768 };
const TIMEOUT_MS = 45_000;
/** Delay before the second screenshot, which detects a scene still moving. */
const SECOND_SHOT_MS = 1_000;

type CaptureBase = {
  key: string;
  target: string;
  commit: string;
  url: string;
  at: string;
  attrs?: Record<string, string | null>;
  ms: number;
};

export type OkCapture = CaptureBase & {
  status: "ok";
  error?: undefined;
  image: string;
  /** The screenshot `drift` compares `image` with. */
  second?: string;
  /** diffImages score between the two screenshots. */
  drift?: number;
};

type FailedCapture = CaptureBase & {
  status: "error" | "timeout";
  error?: string;
  image?: undefined;
};

export type Capture = OkCapture | FailedCapture;

/** What `captureOne` gives: a failure, or a capture with its images unsaved. */
type Taken =
  | { capture: FailedCapture }
  | {
      capture: Omit<OkCapture, "image" | "second">;
      shots: { image: Buffer; second: Buffer };
    };

export const CAPTURES = "captures.jsonl";
export const captureId = (c: { key: string; target: string; commit: string }) =>
  `${c.target}|${c.commit}|${c.key}`;

const ATTRS = `(() => {
  const read = (el, names) => Object.fromEntries(names.map((n) => [n, el ? el.getAttribute(n) : null]));
  // Only math3d-react has #mathbox; reading it on math3d-next would blank the scene's error.
  const mathbox = document.querySelector("#mathbox");
  return {
    ...read(document.querySelector('[data-testid="scene"]'), ["data-renderer", "data-scene-error"]),
    ...read(document.querySelector("canvas"), ["data-backend", "data-transparency", "data-shading"]),
    ...(mathbox ? read(mathbox, ["data-scene-error"]) : {}),
  };
})()`;

const captureOne = async (
  browser: Browser,
  config: Config,
  target: string,
  key: string,
  commit: string,
): Promise<Taken> => {
  const spec = TARGETS[target];
  const url = `${config[spec.app].url}${spec.path(key)}`;
  const started = Date.now();
  const base = { key, target, commit, url, at: new Date().toISOString() };
  // A fresh context per capture, sized before navigating: both apps blank the
  // canvas if the viewport changes after the scene settles.
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  try {
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: TIMEOUT_MS,
    });
    const outcome = await page
      .locator(`${spec.ready}, ${spec.error}`)
      .first()
      .waitFor({ state: "attached", timeout: TIMEOUT_MS })
      .then(() => "done" as const)
      .catch(() => "timeout" as const);
    const attrs = await page.evaluate<Record<string, string | null>>(ATTRS);
    if (outcome === "timeout") {
      const ms = Date.now() - started;
      return { capture: { ...base, status: "timeout", attrs, ms } };
    }
    if (await page.locator(spec.error).count()) {
      const error = attrs["data-scene-error"] ?? "error";
      const ms = Date.now() - started;
      return { capture: { ...base, status: "error", error, attrs, ms } };
    }
    const image = await page.screenshot();
    await page.waitForTimeout(SECOND_SHOT_MS);
    const second = await page.screenshot();
    const drift = image.equals(second)
      ? 0
      : (await diffImages(image, second)).score;
    const ms = Date.now() - started;
    return {
      capture: { ...base, status: "ok", drift, attrs, ms },
      shots: { image, second },
    };
  } catch (e) {
    const error = `harness: ${(e as Error).message.split("\n")[0]}`;
    const ms = Date.now() - started;
    return { capture: { ...base, status: "error", error, ms } };
  } finally {
    await context.close();
  }
};

export type CaptureOptions = {
  keys: string[];
  targets: string[];
  /** Skip a (key, target) captured successfully at the current commit. */
  missingOnly: boolean;
  concurrency: number;
  onProgress?: (done: number, total: number, capture: Capture) => void;
};

export const captureAll = async (
  store: Store,
  config: Config,
  options: CaptureOptions,
) => {
  const commits = Object.fromEntries(
    options.targets.map((t) => [t, appCommit(config, TARGETS[t].app)]),
  );
  const existing = store.latest<Capture>(CAPTURES, captureId);
  const jobs = options.targets.flatMap((target) =>
    options.keys
      .map((key) => ({ key, target, commit: commits[target] }))
      .filter(
        (job) =>
          !options.missingOnly || existing.get(captureId(job))?.status !== "ok",
      ),
  );
  // Real-GPU headless: the default headless shell renders WebGL in SwiftShader
  // and has no WebGPU.
  const browser = await chromium.launch({ channel: "chromium" });
  let done = 0;
  try {
    const queue = [...jobs];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const taken = await captureOne(
          browser,
          config,
          job.target,
          job.key,
          job.commit,
        );
        const capture: Capture =
          "shots" in taken
            ? {
                ...taken.capture,
                image: store.putImage(taken.shots.image),
                second: store.putImage(taken.shots.second),
              }
            : taken.capture;
        store.append(CAPTURES, capture);
        done += 1;
        options.onProgress?.(done, jobs.length, capture);
      }
    };
    await Promise.all(
      Array.from({ length: options.concurrency }, () => worker()),
    );
  } finally {
    await browser.close();
  }
  return { commits, captured: done };
};
