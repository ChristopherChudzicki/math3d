import { env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import { renderScene, withTimeout } from "./render";

it("withTimeout rejects and lets finally run when work outlives the deadline", async () => {
  vi.useFakeTimers();
  const never = new Promise(() => {});
  const p = withTimeout(50, () => never);
  vi.advanceTimersByTime(51);
  await expect(p).rejects.toThrow(/deadline/i);
  vi.useRealTimers();
});

it("withTimeout resolves with fn's value when work finishes before the deadline", async () => {
  await expect(withTimeout(50, async () => "ok")).resolves.toBe("ok");
});

it("closes the browser and rejects when a render outlives the deadline", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  const fakeBrowser = {
    newPage: async () => ({
      setViewport: async () => {},
      goto: () => new Promise(() => {}), // never settles → outlives the deadline
      waitForSelector: async () => {},
      screenshot: async () => new Uint8Array(),
    }),
    close,
  };
  const launch = vi.fn().mockResolvedValue(fakeBrowser);
  // Tiny REAL deadline (1ms): no fake-timer/microtask interleaving to get right,
  // and nothing real launches, so this resolves in ~1ms — NOT the production
  // RENDER_DEADLINE_MS. The never-settling goto guarantees the deadline wins.
  await expect(
    renderScene(env as never, "k", 1, launch as never),
  ).rejects.toThrow(/deadline/i);
  expect(close).toHaveBeenCalled(); // closed on timeout, aborting the hung op
});

// Standard sessions have no WebGL since Chrome 159:
// https://developers.cloudflare.com/changelog/post/2026-12-14-lab-webgl/
it("asks for a lab browser over fetch, which `wrangler dev` also serves", async () => {
  const BROWSER = {
    fetch: vi.fn().mockResolvedValue(new Response("busy", { status: 429 })),
    launch: vi.fn(),
  };

  await expect(
    renderScene({ ...env, BROWSER } as never, "k", 1000),
  ).rejects.toThrow("code: 429");
  const [url, init] = BROWSER.fetch.mock.calls[0];
  expect(new URL(url).searchParams.get("lab")).toBe("true");
  expect(init.method).toBe("POST");
});

it("screenshots a ready scene", async () => {
  const png = new Uint8Array([1]);
  const fakeBrowser = {
    newPage: async () => ({
      setViewport: async () => {},
      goto: async () => {},
      waitForSelector: async () => ({ evaluate: async () => null }),
      screenshot: async () => png,
    }),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const launch = vi.fn().mockResolvedValue(fakeBrowser);

  await expect(
    renderScene(env as never, "k", 1000, launch as never),
  ).resolves.toBe(png);
});

it("rejects at once when the scene reports it can't draw", async () => {
  const screenshot = vi.fn();
  const fakeBrowser = {
    newPage: async () => ({
      setViewport: async () => {},
      goto: async () => {},
      waitForSelector: async () => ({ evaluate: async () => "unsupported" }),
      screenshot,
    }),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const launch = vi.fn().mockResolvedValue(fakeBrowser);

  await expect(
    renderScene(env as never, "k", 1000, launch as never),
  ).rejects.toThrow("scene error: unsupported");
  expect(screenshot).not.toHaveBeenCalled();
});
