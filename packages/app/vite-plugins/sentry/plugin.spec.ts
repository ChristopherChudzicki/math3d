import { sentryVitePlugin } from "@sentry/vite-plugin";
import { sentry } from "./plugin.ts";

// The real plugin sends Sentry telemetry as soon as it is constructed.
vi.mock("@sentry/vite-plugin", () => ({ sentryVitePlugin: vi.fn() }));

const release = {
  SENTRY_ORG_TOKEN: "sntrys_token",
  SENTRY_PROJECT: "math3d",
  VITE_APP_VERSION: "1.2.3",
};

test("a build without a token uploads nothing", () => {
  expect(sentry({ ...release, SENTRY_ORG_TOKEN: undefined })).toBeNull();
});

test("a release build uploads to its project, under its version", () => {
  void sentry(release);
  expect(sentryVitePlugin).toHaveBeenCalledWith(
    expect.objectContaining({
      authToken: release.SENTRY_ORG_TOKEN,
      project: release.SENTRY_PROJECT,
      release: { name: release.VITE_APP_VERSION },
    }),
  );
});

test.each(["SENTRY_PROJECT", "VITE_APP_VERSION"])(
  "a token without %s fails the build",
  (name) => {
    // GitHub Actions passes an unset variable as an empty string.
    expect(() => sentry({ ...release, [name]: "" })).toThrow(
      `missing: ${name}`,
    );
  },
);

test("a token that is not an organization token fails the build", () => {
  expect(() => sentry({ ...release, SENTRY_ORG_TOKEN: "sntryu_x" })).toThrow(
    "must be a Sentry organization auth token",
  );
});
