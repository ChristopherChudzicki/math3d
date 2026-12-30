/**
 * Posts scenes to a math3d account (ADR-0013). Usage: README.md.
 *
 *   node packages/cli/src/cli.ts <command>
 */
import * as fs from "node:fs";
import { defineCommand, runMain } from "citty";
import { readConfig } from "./config.ts";
import { clearTokens, loadTokens, saveTokens } from "./credentials.ts";
import { ReportedError } from "./errors.ts";
import {
  OAuthError,
  pollForTokens,
  revokeToken,
  startDeviceFlow,
  systemClock,
} from "./oauth.ts";
import {
  createScene,
  getAccount,
  getScene,
  listScenes,
  updateScene,
  type SceneCreate,
  type ScenePatch,
} from "./api.ts";
import { getAccessToken } from "./session.ts";

/** Results go to stdout as JSON, for a caller to parse; the rest to stderr. */
const say = (message: string) => process.stderr.write(`${message}\n`);
const result = (value: unknown) =>
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file === "-" ? 0 : file, "utf8"));
  } catch (error) {
    throw new ReportedError(
      `Could not read JSON from ${file}: ${(error as Error).message}`,
    );
  }
}

/** Runs a command, reporting an expected failure as one line. */
const reporting =
  <Context>(run: (context: Context) => Promise<void>) =>
  async (context: Context) => {
    try {
      await run(context);
    } catch (error) {
      if (!(error instanceof ReportedError)) throw error;
      say(error.message);
      process.exitCode = 1;
    }
  };

/** How `login` words the ways a code ends without being approved. */
const NOT_APPROVED: Record<string, string> = {
  access_denied: "The request was denied in the browser.",
  expired_token:
    "The code was not approved in time. Run `math3d auth login` again.",
  // The server has forgotten the code, as it does when the code expires.
  invalid_grant:
    "The code was not approved in time. Run `math3d auth login` again.",
};

const sceneKey = {
  type: "positional",
  description: "The scene's key, the last part of its link",
  required: true,
} as const;

const sceneFile = {
  type: "positional",
  description: 'A JSON file, or "-" to read standard input',
  valueHint: "file",
  required: true,
} as const;

const login = defineCommand({
  meta: {
    name: "login",
    description:
      "Sign in: prints a link to approve in a browser where you are signed in to math3d",
  },
  run: reporting(async () => {
    const config = readConfig();
    const device = await startDeviceFlow(config.apiUrl);
    say(`Open ${device.verification_uri_complete}`);
    say(`and approve it if it shows the code ${device.user_code}.`);
    say("Waiting for approval…");
    const tokens = await pollForTokens(
      config.apiUrl,
      device,
      systemClock,
    ).catch((error: unknown) => {
      if (error instanceof OAuthError && error.code in NOT_APPROVED) {
        throw new ReportedError(NOT_APPROVED[error.code]);
      }
      throw error;
    });
    // Read after the wait, during which another run may have refreshed it.
    const previous = loadTokens(config);
    saveTokens(config, tokens);
    if (previous) {
      // This sign-in replaces the last one here, which would otherwise stay
      // valid. Best effort: the new one stands either way.
      await revokeToken(config.apiUrl, previous.refreshToken).catch(() =>
        say("Could not revoke this computer's earlier sign-in."),
      );
    }
    say("Signed in.");
  }),
});

const logout = defineCommand({
  meta: {
    name: "logout",
    description: "Sign out and revoke the stored tokens",
  },
  run: reporting(async () => {
    const config = readConfig();
    const tokens = loadTokens(config);
    if (tokens) {
      // Revoking the refresh token also revokes every access token from this
      // sign-in. If it fails the tokens stay, so that logout can be retried.
      await revokeToken(config.apiUrl, tokens.refreshToken);
      clearTokens(config);
    }
    say("Signed out.");
  }),
});

const status = defineCommand({
  meta: {
    name: "status",
    description:
      "Ask the server whether this computer is signed in, and to which account",
  },
  run: reporting(async () => {
    const config = readConfig();
    const accessToken = await getAccessToken(config, systemClock);
    const account = await getAccount({ ...config, accessToken });
    say(`Signed in to ${config.apiUrl} as ${account.email}.`);
  }),
});

const auth = defineCommand({
  meta: { name: "auth", description: "Sign in, sign out, check the sign-in" },
  subCommands: { login, logout, status },
});

const create = defineCommand({
  meta: {
    name: "create",
    description:
      "Create a scene in your account from { title?, items, itemOrder }",
  },
  args: { file: sceneFile },
  run: reporting(async ({ args }) => {
    const config = readConfig();
    const body = readJson(args.file) as SceneCreate;
    const accessToken = await getAccessToken(config, systemClock);
    const scene = await createScene({ ...config, accessToken }, body);
    result({ key: scene.key, url: `${config.appUrl}/${scene.key}` });
  }),
});

const update = defineCommand({
  meta: {
    name: "update",
    description:
      "Change one of your scenes: any of { title, items, itemOrder, archived }",
  },
  args: { key: sceneKey, file: sceneFile },
  run: reporting(async ({ args }) => {
    const config = readConfig();
    const body = readJson(args.file) as ScenePatch;
    const accessToken = await getAccessToken(config, systemClock);
    const scene = await updateScene({ ...config, accessToken }, args.key, body);
    result({ key: scene.key, url: `${config.appUrl}/${scene.key}` });
  }),
});

const get = defineCommand({
  meta: {
    name: "get",
    description: "Print a scene, anyone's, as JSON; needs no sign-in",
  },
  args: { key: sceneKey },
  run: reporting(async ({ args }) => {
    result(await getScene(readConfig().apiUrl, args.key));
  }),
});

const optionalNumber = (value?: string) =>
  value === undefined ? undefined : Number(value);

const list = defineCommand({
  meta: {
    name: "list",
    description:
      "Print your scenes as JSON { items, count }, most recently changed first",
  },
  args: {
    limit: {
      type: "string",
      description: "How many to print; 20 if omitted",
      valueHint: "number",
    },
    offset: {
      type: "string",
      description: "How many to skip first",
      valueHint: "number",
    },
  },
  run: reporting(async ({ args }) => {
    const config = readConfig();
    const accessToken = await getAccessToken(config, systemClock);
    result(
      await listScenes(
        { ...config, accessToken },
        {
          limit: optionalNumber(args.limit),
          offset: optionalNumber(args.offset),
        },
      ),
    );
  }),
});

const scene = defineCommand({
  meta: { name: "scene", description: "Create, change, read and list scenes" },
  subCommands: { create, update, get, list },
});

export const main = defineCommand({
  meta: {
    name: "math3d",
    description: "Create, change, read and list math3d scenes",
  },
  subCommands: { auth, scene },
});

if (import.meta.main) void runMain(main);
