/**
 * The OAuth device flow (RFC 8628) against this app's own OAuth server
 * (ADR-0013): ask for a code, have a signed-in person approve it in a
 * browser, and poll for the tokens.
 */
import type { Tokens } from "./credentials.ts";
import { ReportedError, UnreachableError } from "./errors.ts";
import { request } from "./request.ts";

/** Registered by webserver/authentication/migrations/0010_cli_oauth_client.py. */
const CLIENT_ID = "math3d-cli";
/** Create and update scenes, and list them. */
const SCOPE = "scenes:write scenes:read";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

export type Clock = {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export const systemClock: Clock = {
  now: Date.now,
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

export type DeviceAuthorization = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  /** Seconds until the codes stop working. */
  expires_in: number;
  /** Seconds to wait between polls. */
  interval: number;
};

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

/**
 * The server refused: `code` is its OAuth error, such as `access_denied`, or
 * `http_503` for an answer that carried none.
 */
export class OAuthError extends ReportedError {
  override name = "OAuthError";

  code: string;

  constructor(code: string) {
    super(`The sign-in server answered "${code}".`);
    this.code = code;
  }
}

const hasErrorCode = (body: unknown): body is { error: string } =>
  typeof body === "object" &&
  body !== null &&
  "error" in body &&
  typeof body.error === "string";

/** OAuth bodies are form-encoded; the device-code endpoint refuses any other. */
async function postForm(
  url: string,
  fields: Record<string, string>,
): Promise<unknown> {
  const response = await request(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new OAuthError(
      hasErrorCode(body) ? body.error : `http_${response.status}`,
    );
  }
  return body;
}

const toTokens = (response: TokenResponse, now: number): Tokens => ({
  accessToken: response.access_token,
  refreshToken: response.refresh_token,
  expiresAt: now + response.expires_in * 1000,
});

export async function startDeviceFlow(
  apiUrl: string,
): Promise<DeviceAuthorization> {
  const device = await postForm(`${apiUrl}/identity/o/api/device/code`, {
    client_id: CLIENT_ID,
    scope: SCOPE,
  });
  const { verification_uri_complete: link } = device as DeviceAuthorization;
  // A person opens the link while signed in. A server that isn't math3d's
  // could send math3d's own approval page, with a code that server holds.
  if (!URL.canParse(link) || new URL(link).origin !== apiUrl) {
    throw new ReportedError(
      `The sign-in server sent an approval link that is not on ${apiUrl}.`,
    );
  }
  return device as DeviceAuthorization;
}

/**
 * Polls until the code is approved, through answers of "not yet", server
 * errors and a dropped connection. Throws an OAuthError when it is denied
 * (`access_denied`) or its time runs out (`expired_token`).
 */
export async function pollForTokens(
  apiUrl: string,
  device: DeviceAuthorization,
  clock: Clock,
): Promise<Tokens> {
  const deadline = clock.now() + device.expires_in * 1000;
  let interval = device.interval * 1000;
  while (clock.now() + interval < deadline) {
    await clock.sleep(interval);
    try {
      const response = await postForm(`${apiUrl}/identity/o/api/token`, {
        grant_type: DEVICE_GRANT,
        client_id: CLIENT_ID,
        device_code: device.device_code,
      });
      return toTokens(response as TokenResponse, clock.now());
    } catch (error) {
      const code = error instanceof OAuthError ? error.code : undefined;
      if (code === "slow_down") {
        // RFC 8628 section 3.5: wait 5 seconds longer from here on.
        interval += 5000;
      } else if (
        !(error instanceof UnreachableError) &&
        code !== "authorization_pending" &&
        !code?.startsWith("http_5")
      ) {
        throw error;
      }
    }
  }
  throw new OAuthError("expired_token");
}

/** The server replaces the refresh token too: the one passed stops working. */
export async function refreshTokens(
  apiUrl: string,
  refreshToken: string,
  clock: Clock,
): Promise<Tokens> {
  const response = await postForm(`${apiUrl}/identity/o/api/token`, {
    grant_type: "refresh_token",
    client_id: CLIENT_ID,
    refresh_token: refreshToken,
  });
  return toTokens(response as TokenResponse, clock.now());
}

export async function revokeToken(
  apiUrl: string,
  token: string,
): Promise<void> {
  await postForm(`${apiUrl}/identity/o/api/revoke`, {
    client_id: CLIENT_ID,
    token,
  });
}
