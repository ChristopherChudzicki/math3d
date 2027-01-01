import { server } from "@math3d/mock-api/node";
import { mockAuth } from "@math3d/mock-api";
import { shownToasts } from "@/ui/Toast/toasts";
import { resetRendererPreference } from "@/services/renderer/rendererPreference";
import { threeViewport } from "@/test_util/threeViewport";
import type { ThreeViewportProps } from "@/test_util/threeViewport";

// jest-dom adds custom matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import "@testing-library/jest-dom/vitest";

import { failOnConsole } from "@math3d/test-utils";

failOnConsole();

/**
 * JSDOM does not support enough ShadowDOM for MathLive to function properly, so
 * this mocks it with a textarea.
 */
vitest.mock("@/ui/MathLive/MathField");

vitest.mock("@math3d/math-live", () => vi.importActual("@/__mocks__/mathlive"));

/**
 * Sentry isn't initialized in tests, so capturing is a no-op either way; these
 * spies let any spec assert on what was reported.
 */
vi.mock("@sentry/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sentry/react")>()),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

/** JSDOM has neither WebGPU nor WebGL2 for three.js to draw with. */
vi.mock("@math3d/renderer-three", async () => {
  const shared = await import("@/test_util/threeViewport");
  return {
    Viewport: (props: ThreeViewportProps) =>
      shared.threeViewport.Component(props),
  };
});

/**
 * JSDOM implements neither ResizeObserver nor IntersectionObserver. A stand-in
 * that never reports is enough: JSDOM has no layout, so what these observe is
 * exercised in a real browser, or by a spec that stubs its own observer.
 */
// eslint-disable-next-line no-restricted-syntax -- called with `new`, which an arrow function can't be
function SilentObserverMock() {
  return { observe() {}, unobserve() {}, disconnect() {} };
}
vi.stubGlobal("ResizeObserver", SilentObserverMock);
vi.stubGlobal("IntersectionObserver", SilentObserverMock);

/**
 * The router calls `scrollTo` to restore scroll and `scrollIntoView` for a
 * URL's hash. JSDOM lacks `scrollIntoView`, and its `scrollTo` prints "Not
 * implemented" on every call.
 */
vi.stubGlobal("scrollTo", () => {});
Element.prototype.scrollIntoView ??= () => {};

/**
 * API mocking for our tests.
 * Reset any test-specific handlers between tests.
 */
beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetRendererPreference();
  mockAuth.setCurrentUser(null);
  // A mutation that failed after the previous test ended isn't this test's.
  shownToasts.length = 0;
  // A failed mutation toasts unless its call site opts out, so an unasserted
  // toast is a missing opt-out or a missing expectToast. onTestFinished runs
  // after every afterEach, so this throw can't skip RTL's cleanup.
  onTestFinished(() => {
    const unacknowledged = shownToasts.splice(0);
    if (unacknowledged.length > 0) {
      throw new Error(
        `Unacknowledged toast(s): ${JSON.stringify(unacknowledged)}. Assert with expectToast(text), or fix the call site that shows it (a mutation opts out with meta: { errorToast: false }).`,
      );
    }
  });
});
afterEach(() => {
  server.resetHandlers();
  threeViewport.Component = threeViewport.RendersNothing;
});
afterAll(() => server.close());
