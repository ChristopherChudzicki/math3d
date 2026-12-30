import { tagsFor, type Item, type Tag } from "./tags.ts";

export type Pass2Label = "equal" | "clean" | "unclean" | "excluded";

export type SceneSummary = {
  key: string;
  weight: number;
  /** `type:<ITEM_TYPE>`, `types:<A>+<B>`, `flag:<pass-1 flag>`, `tag:<Tag>`. */
  features: string[];
  tags: Tag[];
  pass2: Pass2Label;
  clusters: string[];
};

export type SampleEntry = SceneSummary & { groups: string[] };

export type SampleOptions = {
  top: number;
  random: number;
  seed: number;
  /** Most-viewed example keys of each pass-2 cluster (`examples.json`). */
  examples: Record<string, string[]>;
  calibrationClusters: number;
  examplesPerCluster: number;
};

export const summarize = (
  legacy: {
    key: string;
    times_accessed: number;
    migrated: { items: Item[]; item_order?: Record<string, string[]> } | null;
  },
  pass1Flags: string[],
  pass2:
    { verdict: string; clusters?: string[]; pairs?: unknown[] } | undefined,
  realRoot = false,
): SceneSummary => {
  const items = legacy.migrated?.items ?? [];
  const tags = tagsFor(items, {
    order: legacy.migrated?.item_order,
    realRoot,
  });
  const types = new Set(items.map((item) => item.type));
  types.delete("FOLDER");
  let label: Pass2Label = "excluded";
  if (pass2?.verdict === "clean") {
    label = pass2.pairs?.length ? "clean" : "equal";
  } else if (pass2?.verdict === "unclean") {
    label = "unclean";
  }
  const sorted = [...types].sort();
  return {
    key: legacy.key,
    weight: legacy.times_accessed,
    features: [
      ...sorted.map((t) => `type:${t}`),
      ...sorted.flatMap((a, i) =>
        sorted.slice(i + 1).map((b) => `types:${a}+${b}`),
      ),
      ...pass1Flags.map((f) => `flag:${f}`),
      ...tags.map((t) => `tag:${t}`),
    ],
    tags,
    pass2: label,
    clusters: pass2?.clusters ?? [],
  };
};

/** mulberry32: a small seeded PRNG, so a sample is reproducible from its seed. */
const prng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const byWeight = (a: SceneSummary, b: SceneSummary) =>
  b.weight - a.weight || a.key.localeCompare(b.key);

/** The `differ` clusters carrying the most weight, heaviest first. */
export const heaviestDifferClusters = (scenes: SceneSummary[], n: number) => {
  const weights = new Map<string, number>();
  for (const scene of scenes) {
    for (const cluster of scene.clusters) {
      if (cluster.split("|")[2] !== "differ") continue;
      weights.set(cluster, (weights.get(cluster) ?? 0) + scene.weight);
    }
  }
  return [...weights]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([cluster]) => cluster);
};

/**
 * Groups: `top` (most viewed), `random` (uniform over all scenes, so it
 * estimates the raw failure rate), `feature:<f>` (the most-viewed scene with a
 * feature no other sampled scene has) and `calibration:<cluster>` (pass 2's
 * examples of its heaviest `differ` clusters). A scene can be in several.
 */
export const selectSample = (
  scenes: SceneSummary[],
  options: SampleOptions,
): SampleEntry[] => {
  const groups = new Map<string, string[]>();
  const add = (key: string, group: string) => {
    groups.set(key, [...(groups.get(key) ?? []), group]);
  };
  const ranked = [...scenes].sort(byWeight);
  ranked.slice(0, options.top).forEach((s) => add(s.key, "top"));

  const random = prng(options.seed);
  const pool = [...scenes].sort((a, b) => a.key.localeCompare(b.key));
  const count = Math.min(options.random, pool.length);
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    add(pool[i].key, "random");
  }

  const covered = new Set(
    scenes.filter((s) => groups.has(s.key)).flatMap((s) => s.features),
  );
  for (const scene of ranked) {
    const missing = scene.features.filter((f) => !covered.has(f));
    if (!missing.length) continue;
    missing.forEach((f) => {
      add(scene.key, `feature:${f}`);
      covered.add(f);
    });
  }

  const known = new Set(scenes.map((s) => s.key));
  for (const cluster of heaviestDifferClusters(
    scenes,
    options.calibrationClusters,
  )) {
    (options.examples[cluster] ?? [])
      .filter((key) => known.has(key))
      .slice(0, options.examplesPerCluster)
      .forEach((key) => add(key, `calibration:${cluster}`));
  }

  return ranked.flatMap((scene) => {
    const sampled = groups.get(scene.key);
    return sampled ? [{ ...scene, groups: sampled }] : [];
  });
};

/**
 * An earlier sample's keys and groups, re-summarized from the current data, so
 * a re-run compares the same scenes. A key no longer in `scenes` is dropped.
 */
export const reuseSample = (
  scenes: SceneSummary[],
  previous: Pick<SampleEntry, "key" | "groups">[],
): SampleEntry[] => {
  const groups = new Map(previous.map((e) => [e.key, e.groups]));
  return [...scenes].sort(byWeight).flatMap((scene) => {
    const sampled = groups.get(scene.key);
    return sampled ? [{ ...scene, groups: sampled }] : [];
  });
};
