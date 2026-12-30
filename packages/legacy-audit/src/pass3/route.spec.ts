import { describe, expect, it } from "vitest";
import type { Capture, OkCapture } from "./capture.ts";
import { DRIFT_TOLERANCE, pairId, routeOf } from "./route.ts";

const capture = (extra: Partial<OkCapture> = {}): OkCapture => ({
  key: "k",
  target: "t",
  commit: "c",
  url: "u",
  at: "",
  status: "ok",
  image: "img",
  drift: 0,
  ms: 0,
  ...extra,
});
const failed: Capture = {
  ...capture(),
  status: "timeout",
  image: undefined,
};
const THRESHOLD = 0.1;
const below = { score: THRESHOLD, area: 0 };
const above = { score: THRESHOLD + 0.01, area: 0 };

describe("routeOf", () => {
  it.each([
    ["both_failed", failed, failed],
    ["next_failed", capture(), failed],
    ["react_failed", failed, capture()],
    ["unstable", capture({ drift: DRIFT_TOLERANCE * 2 }), capture()],
    ["unstable", capture(), capture({ drift: DRIFT_TOLERANCE * 2 })],
  ] as const)("routes %s", (route, react, next) => {
    expect(routeOf(react, next, above, [], THRESHOLD)).toBe(route);
  });

  it("calls a pair at or under the threshold alike, tagged or not", () => {
    expect(
      routeOf(capture(), capture(), below, ["implicit_surface"], THRESHOLD),
    ).toBe("alike");
  });

  it("splits differing pairs by whether an intended difference may apply", () => {
    expect(routeOf(capture(), capture(), above, [], THRESHOLD)).toBe(
      "unexpected",
    );
    expect(
      routeOf(capture(), capture(), above, ["implicit_surface"], THRESHOLD),
    ).toBe("tagged");
  });
});

describe("pairId", () => {
  it("changes when either image or failure changes, so a verdict lapses", () => {
    const id = pairId("t", capture(), capture());
    expect(pairId("t", capture(), capture({ image: "other" }))).not.toBe(id);
    expect(pairId("t", capture(), failed)).not.toBe(id);
    expect(pairId("t", capture(), capture())).toBe(id);
  });
});
