import { expect, it, test } from "vitest";
import worker from "./index";

it("redirects to the same path and query on www, with a lifetime", () => {
  const res = worker.fetch(new Request("https://math3d.org/abc?x=1&y=%2F"));

  expect(res.status).toBe(301);
  expect(res.headers.get("Location")).toBe(
    "https://www.math3d.org/abc?x=1&y=%2F",
  );
  expect(res.headers.get("Cache-Control")).toBe("max-age=3600");
});

it("stays on www when the path looks like another host", () => {
  const res = worker.fetch(new Request("https://math3d.org//evil.example"));

  expect(res.headers.get("Location")).toBe(
    "https://www.math3d.org//evil.example",
  );
});

test.each([
  { method: "HEAD", status: 301 },
  { method: "POST", status: 308 },
])("answers $method with a $status", ({ method, status }) => {
  const res = worker.fetch(new Request("https://math3d.org/abc", { method }));

  expect(res.status).toBe(status);
});
