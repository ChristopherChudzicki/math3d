import { execFileSync } from "node:child_process";

export type App = "react" | "next";

export type Target = {
  app: App;
  /** Query string of the capture, which the editor route also honours. */
  query: string;
  path: (key: string) => string;
  /** Matches once the scene is drawn and settled. */
  ready: string;
  /** Matches when the page gives up on drawing the scene. */
  error: string;
};

const NEXT_SCENE = '[data-testid="scene"]';

const nextTarget = (query: string): Target => ({
  app: "next",
  query,
  path: (key) => `/app/frame/${encodeURIComponent(key)}?${query}`,
  ready: `${NEXT_SCENE}[data-scene-ready="true"]`,
  error: `${NEXT_SCENE}[data-scene-error]`,
});

/**
 * `react` is the baseline every other target is compared against.
 * `next:threejs` keeps order-independent transparency and glossy shading on,
 * as math3d-next will ship.
 */
export const TARGETS: Record<string, Target> = {
  react: {
    app: "react",
    query: "",
    path: (key) => `/${encodeURIComponent(key)}?frame`,
    ready: '#mathbox[data-scene-ready="true"]',
    error: '#mathbox[data-scene-error="true"]',
  },
  "next:threejs": nextTarget("renderer=threejs"),
};

export const DEFAULT_TARGETS = ["react", "next:threejs"];

export const BASELINE = "react";

/**
 * Where each app is served and the checkout it is served from. The backend
 * re-translates a legacy scene on every GET, so its checkout is part of what
 * math3d-next draws.
 */
export type Config = {
  react: { url: string; checkout: string };
  next: { url: string; checkout: string; backendCheckout: string };
  /** docker-compose.yml of the stack whose database the backend uses. */
  composeFile: string;
  /** The database the backend uses, in that stack's `db` service; default `math3d`. */
  database?: string;
};

export const EXAMPLE_CONFIG: Config = {
  react: {
    url: "http://localhost:3141",
    checkout: "/path/to/math3d-react",
  },
  next: {
    url: "http://math3d.localhost:3008",
    checkout: "/path/to/math3d-next/worktree",
    backendCheckout: "/path/to/math3d-next",
  },
  composeFile: "/path/to/math3d-next/docker-compose.yml",
  database: "math3d",
};

/** The checkout's short commit, suffixed `-dirty` when tracked files differ. */
export const commitOf = (checkout: string) => {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8" }).trim();
  const sha = git("rev-parse", "--short", "HEAD");
  return git("status", "--porcelain", "--untracked-files=no")
    ? `${sha}-dirty`
    : sha;
};

export const appCommit = (config: Config, app: App) =>
  app === "react"
    ? commitOf(config.react.checkout)
    : `${commitOf(config.next.checkout)}+be.${commitOf(config.next.backendCheckout)}`;

export const parseTargets = (list: string | undefined) => {
  const names = list ? list.split(",") : DEFAULT_TARGETS;
  for (const name of names) {
    if (!Object.hasOwn(TARGETS, name)) {
      throw new Error(
        `Unknown target ${name}; known: ${Object.keys(TARGETS).join(", ")}`,
      );
    }
  }
  return names;
};
