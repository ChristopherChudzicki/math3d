import { AI_REVIEWS, customId, type AiReview } from "./ai.ts";
import { CAPTURES, type Capture } from "./capture.ts";
import { diffImages, type DiffStats } from "./diff.ts";
import type { SampleEntry } from "./sample.ts";
import type { Store } from "./store.ts";
import { appliesTo, TAGS, type Tag } from "./tags.ts";
import { BASELINE } from "./targets.ts";

/**
 * Where a (scene, target) pair goes. The script never decides that a
 * difference is intended; it only orders the review queue.
 */
export type Route =
  | "taken_over"
  | "next_failed"
  | "unexpected"
  | "tagged"
  | "unstable"
  | "react_failed"
  | "both_failed"
  | "alike";

export const ROUTE_ORDER: Route[] = [
  "next_failed",
  "unexpected",
  "tagged",
  "unstable",
  "react_failed",
  "both_failed",
  "taken_over",
  "alike",
];

export const VERDICT_KINDS = [
  "regression",
  "intended",
  "fine",
  "react_wrong",
] as const;

export type Verdict = {
  id: string;
  key: string;
  target: string;
  verdict: (typeof VERDICT_KINDS)[number];
  note: string;
  by: string;
  at: string;
};

export const VERDICTS = "verdicts.jsonl";
/** Identical failed pairs share a pair id across scenes; a verdict is for one scene. */
export const verdictId = (key: string, pairId: string) => `${key}|${pairId}`;
export const DIFFS = "diffs.jsonl";

export type DiffRecord = DiffStats & {
  react: string;
  next: string;
  heatmap: string;
};

export type Pair = {
  entry: SampleEntry;
  target: string;
  react?: Capture;
  next?: Capture;
  diff?: DiffRecord;
  route: Route;
  /** Intended differences that could apply to this target. */
  tags: Tag[];
  /** Identifies what was reviewed: a verdict holds until this changes. */
  id: string;
  verdict?: Verdict;
  /** The model's review of these two images. */
  ai?: AiReview;
};

/** Second screenshots that differ by more than this mark a capture unstable. */
export const DRIFT_TOLERANCE = 0.02;
export const DEFAULT_THRESHOLD = 0.05;

const outcome = (c: Capture | undefined) => {
  if (!c) return "missing";
  return c.status === "ok" ? c.image : `${c.status}:${c.error ?? ""}`;
};

export const pairId = (target: string, react?: Capture, next?: Capture) =>
  `${target}|${outcome(react)}|${outcome(next)}`;

export const routeOf = (
  react: Capture | undefined,
  next: Capture | undefined,
  diff: DiffStats | undefined,
  tags: Tag[],
  threshold: number,
): Route => {
  const reactOk = react?.status === "ok";
  const nextOk = next?.status === "ok";
  if (!reactOk && !nextOk) return "both_failed";
  if (!nextOk) return "next_failed";
  if (!reactOk) return "react_failed";
  if (
    (react.drift ?? 0) > DRIFT_TOLERANCE ||
    (next.drift ?? 0) > DRIFT_TOLERANCE
  ) {
    return "unstable";
  }
  if (!diff || diff.score <= threshold) return "alike";
  return tags.length ? "tagged" : "unexpected";
};

const diffKey = (react: string, next: string) => `${react}|${next}`;

/** Diffs every captured pair, reusing earlier diffs of the same two images. */
export const ensureDiffs = async (
  store: Store,
  pairs: { react?: Capture; next?: Capture }[],
) => {
  const cache = store.latest<DiffRecord>(DIFFS, (d) =>
    diffKey(d.react, d.next),
  );
  for (const { react, next } of pairs) {
    if (react?.status !== "ok" || next?.status !== "ok") continue;
    const id = diffKey(react.image, next.image);
    if (cache.has(id)) continue;
    const result = await diffImages(
      store.readImage(react.image),
      store.readImage(next.image),
      { heatmap: true },
    );
    const record: DiffRecord = {
      react: react.image,
      next: next.image,
      score: result.score,
      area: result.area,
      heatmap: result.heatmap ? store.putImage(result.heatmap) : "",
    };
    store.append(DIFFS, record);
    cache.set(id, record);
  }
  return cache;
};

/** The latest capture of each (key, target), whatever its commit. */
const latestCaptures = (store: Store) =>
  store.latest<Capture>(CAPTURES, (c) => `${c.target}|${c.key}`);

export const buildPairs = async (
  store: Store,
  sample: SampleEntry[],
  targets: string[],
  thresholds: Record<string, number>,
  /** Keys whose Scene row a seed file owns, so math3d-next skips the translator. */
  takenOver: Set<string>,
): Promise<Pair[]> => {
  const captures = latestCaptures(store);
  const raw = targets
    .filter((t) => t !== BASELINE)
    .flatMap((target) =>
      sample.map((entry) => ({
        entry,
        target,
        react: captures.get(`${BASELINE}|${entry.key}`),
        next: captures.get(`${target}|${entry.key}`),
      })),
    );
  const diffs = await ensureDiffs(store, raw);
  const verdicts = store.latest<Verdict>(VERDICTS, (v) =>
    verdictId(v.key, v.id),
  );
  const reviews = store.latest<AiReview>(AI_REVIEWS, (r) => r.custom_id);
  return raw.map(({ entry, target, react, next }) => {
    const diff =
      react?.image && next?.image
        ? diffs.get(diffKey(react.image, next.image))
        : undefined;
    const tags = entry.tags.filter((t) => appliesTo(t, target));
    const id = pairId(target, react, next);
    return {
      entry,
      target,
      react,
      next,
      diff,
      tags,
      id,
      route: takenOver.has(entry.key)
        ? "taken_over"
        : routeOf(
            react,
            next,
            diff,
            tags,
            thresholds[target] ?? DEFAULT_THRESHOLD,
          ),
      verdict: verdicts.get(verdictId(entry.key, id)),
      ai: reviews.get(customId(entry.key, id)),
    };
  });
};

export const tagNotes = (tags: Tag[]) => tags.map((t) => TAGS[t]);
