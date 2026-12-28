import { expect, test } from "vitest";
import { createScene, updateScene, type Api } from "./api.ts";
import { jsonResponse, stubFetch } from "./test_util/index.ts";

const body = { items: [], itemOrder: {} };

const api: Api = {
  apiUrl: "https://api.example.test",
  accessToken: "the-token",
};

test("createScene posts the body with the token and returns the scene", async () => {
  const fetch = stubFetch(jsonResponse({ key: "abc123" }, 201));

  const scene = await createScene(api, body);

  expect(scene.key).toBe("abc123");
  const [request] = fetch.requests;
  expect(request.method).toBe("POST");
  expect(request.url).toBe(`${api.apiUrl}/v1/scenes/`);
  expect(request.headers.get("Authorization")).toBe(
    `Bearer ${api.accessToken}`,
  );
  expect(await request.json()).toEqual(body);
});

test("updateScene patches the scene with that key", async () => {
  const fetch = stubFetch(jsonResponse({ key: "abc123" }));

  await updateScene(api, "abc123", { title: "New" });

  const [request] = fetch.requests;
  expect(request.method).toBe("PATCH");
  expect(request.url).toBe(`${api.apiUrl}/v1/scenes/abc123/`);
  expect(await request.json()).toEqual({ title: "New" });
});

test("a refusal carries the server's explanation", async () => {
  const detail = [{ loc: ["body", "payload", "items"], msg: "Field required" }];
  stubFetch(jsonResponse({ detail }, 422));

  await expect(createScene(api, body)).rejects.toThrow(/422.*Field required/);
});

test("a 401 says to sign in again", async () => {
  stubFetch(jsonResponse({ detail: "Invalid token." }, 401));

  await expect(createScene(api, body)).rejects.toThrow(/math3d auth login/);
});

test.each([
  { seconds: 45, wait: "1 min" },
  { seconds: 82_801, wait: "24 h" },
])(
  "a 429 for $seconds s says to wait about $wait",
  async ({ seconds, wait }) => {
    stubFetch(
      new Response("{}", {
        status: 429,
        headers: { "Retry-After": `${seconds}` },
      }),
    );

    await expect(createScene(api, body)).rejects.toThrow(
      `Try again in about ${wait}.`,
    );
  },
);

test("a server that cannot be reached is named", async () => {
  stubFetch(new TypeError("fetch failed"));

  await expect(createScene(api, body)).rejects.toThrow(
    "Could not reach https://api.example.test/v1/scenes/: fetch failed",
  );
});
