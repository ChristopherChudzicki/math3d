import { describe, expect, test } from "vitest";
import {
  pollForTokens,
  refreshTokens,
  startDeviceFlow,
  type DeviceAuthorization,
} from "./oauth.ts";
import {
  fakeClock,
  stubFetch,
  formOf,
  jsonResponse,
} from "./test_util/index.ts";

const API = "https://api.example.test";

const makeDevice = (
  overrides: Partial<DeviceAuthorization> = {},
): DeviceAuthorization => ({
  device_code: "device-code",
  user_code: "ABCD-EFGH",
  verification_uri: `${API}/identity/o/device`,
  verification_uri_complete: `${API}/identity/o/device?code=ABCD-EFGH`,
  expires_in: 300,
  interval: 5,
  ...overrides,
});

const granted = () =>
  jsonResponse({
    access_token: "access",
    refresh_token: "refresh",
    expires_in: 3600,
  });
const refused = (error: string) => jsonResponse({ error }, 400);

test("startDeviceFlow asks for both scenes scopes in a form-encoded body", async () => {
  const device = makeDevice();
  const fetch = stubFetch(jsonResponse(device));

  expect(await startDeviceFlow(API)).toEqual(device);

  const [request] = fetch.requests;
  expect(request.url).toBe(`${API}/identity/o/api/device/code`);
  expect(request.headers.get("Content-Type")).toBe(
    "application/x-www-form-urlencoded",
  );
  expect(await formOf(request)).toEqual({
    client_id: "math3d-cli",
    scope: "scenes:write scenes:read",
  });
});

test("startDeviceFlow refuses an approval link on another site", async () => {
  const elsewhere = "https://api.math3d.org/identity/o/device?code=ABCD-EFGH";
  stubFetch(jsonResponse(makeDevice({ verification_uri_complete: elsewhere })));

  await expect(startDeviceFlow(API)).rejects.toThrow(/approval link/);
});

describe("pollForTokens", () => {
  test("waits the interval before each poll and returns the tokens once approved", async () => {
    const clock = fakeClock();
    const fetch = stubFetch(
      refused("authorization_pending"),
      refused("authorization_pending"),
      granted(),
    );
    const device = makeDevice();
    const interval = device.interval * 1000;

    const tokens = await pollForTokens(API, device, clock);

    expect(clock.slept).toEqual([interval, interval, interval]);
    expect(tokens).toEqual({
      accessToken: "access",
      refreshToken: "refresh",
      expiresAt: clock.now() + 3600_000,
    });
    expect(await formOf(fetch.requests[0])).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      client_id: "math3d-cli",
      device_code: device.device_code,
    });
  });

  test("waits 5 seconds longer after the server says slow_down", async () => {
    const clock = fakeClock();
    stubFetch(
      refused("slow_down"),
      refused("authorization_pending"),
      granted(),
    );
    const device = makeDevice();
    const interval = device.interval * 1000;

    await pollForTokens(API, device, clock);

    expect(clock.slept).toEqual([interval, interval + 5000, interval + 5000]);
  });

  test("keeps polling through a server error that has no OAuth error code", async () => {
    stubFetch(jsonResponse({ error: { status: 503 } }, 503), granted());

    const tokens = await pollForTokens(API, makeDevice(), fakeClock());

    expect(tokens.accessToken).toBe("access");
  });

  test("keeps polling through a dropped connection", async () => {
    stubFetch(new TypeError("fetch failed"), granted());

    const tokens = await pollForTokens(API, makeDevice(), fakeClock());

    expect(tokens.accessToken).toBe("access");
  });

  test("stops at once when the code is denied", async () => {
    const fetch = stubFetch(refused("access_denied"));

    await expect(
      pollForTokens(API, makeDevice(), fakeClock()),
    ).rejects.toMatchObject({ code: "access_denied" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("gives up when the code's time runs out", async () => {
    const fetch = stubFetch(
      refused("authorization_pending"),
      refused("authorization_pending"),
    );
    const device = makeDevice({ interval: 5, expires_in: 12 });

    await expect(pollForTokens(API, device, fakeClock())).rejects.toMatchObject(
      { code: "expired_token" },
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

test("refreshTokens trades the refresh token for a new pair", async () => {
  const clock = fakeClock();
  const fetch = stubFetch(granted());

  const tokens = await refreshTokens(API, "old-refresh", clock);

  expect(tokens).toEqual({
    accessToken: "access",
    refreshToken: "refresh",
    expiresAt: clock.now() + 3600_000,
  });
  expect(await formOf(fetch.requests[0])).toEqual({
    grant_type: "refresh_token",
    client_id: "math3d-cli",
    refresh_token: "old-refresh",
  });
});
