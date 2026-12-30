import { env } from "cloudflare:workers";
import { afterEach, assert, expect, it, vi } from "vitest";
import { renderAndCache } from "./renderAndCache";
import { sceneImageKey } from "./keys";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

afterEach(async () => {
  vi.unstubAllGlobals();
  await env.SCREENSHOTS_BUCKET.delete(sceneImageKey("k"));
});

it("renders and caches (no lock, no existence gate)", async () => {
  const render = vi.fn().mockResolvedValue(PNG);
  await renderAndCache(env, "k", undefined, render);
  expect(render).toHaveBeenCalledWith(env, "k", env.RENDER_DEADLINE_MS);
  const stored = await env.SCREENSHOTS_BUCKET.get(sceneImageKey("k"));
  assert(stored);
  expect(new Uint8Array(await stored.arrayBuffer())).toEqual(PNG);
});

it("swallows a render failure without throwing or storing", async () => {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const render = vi.fn().mockRejectedValue(new Error("boom"));
  await renderAndCache(env, "k", undefined, render); // must not reject
  expect(await env.SCREENSHOTS_BUCKET.get(sceneImageKey("k"))).toBeNull();
  expect(errorSpy.mock.calls[0][0]).toContain("boom");
  errorSpy.mockRestore();
});

it("reports a render that hangs before Cloudflare would cancel it", async () => {
  vi.useFakeTimers();
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const hang = () => new Promise<never>(() => {});
  await Promise.all([
    renderAndCache(env, "k", undefined, hang),
    vi.advanceTimersByTimeAsync(28_000), // Cloudflare's limit is 30s
  ]);
  expect(errorSpy.mock.calls[0][0]).toContain("deadline");
  errorSpy.mockRestore();
  vi.useRealTimers();
});
