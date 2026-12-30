import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import worker from "./index";
import { renderScene } from "./render";

// In its own file because the SDK caches its client, and so its DSN, per isolate.

vi.mock(import("./render"), async (importOriginal) => ({
  ...(await importOriginal()),
  renderScene: vi.fn(),
}));

it("reports a failed render to Sentry, without the request's headers or body", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(await new Response(init.body).text());
    return new Response("{}");
  });
  // Past the 2s the SDK's own flush waits after the response, as real renders are.
  vi.mocked(renderScene).mockImplementation(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 2500);
    });
    throw new Error("scene error: unsupported");
  });

  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request("https://render.test/render", {
      method: "POST",
      body: JSON.stringify({ key: "good" }),
      headers: { authorization: `Bearer ${env.RENDER_SECRET}` },
    }),
    { ...env, SENTRY_DSN: "https://public@sentry.test/1" },
    ctx,
  );
  expect(res.status).toBe(202);
  await waitOnExecutionContext(ctx);

  // An envelope is one JSON document per line: its header, the item's, the event.
  const event = JSON.parse(sent.join("\n").split("\n")[2]);
  expect(event.exception.values[0].value).toBe("scene error: unsupported");
  expect(event.tags).toEqual({ sceneKey: "good" });
  expect(event.request).toEqual({
    method: "POST",
    url: "https://render.test/render",
  });
});
