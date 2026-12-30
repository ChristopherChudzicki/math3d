/**
 * Legacy audit, pass 3: screenshots of a sample of legacy scenes in
 * math3d-react and math3d-next, diffed and routed for review. See
 * docs/reports/legacy-audit/README.md, "Running pass 3".
 *
 *   yarn pass3 <command> --dir <out dir> [options]
 */
import * as fs from "node:fs";
import * as readline from "node:readline";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import * as access from "./access.ts";
import { PROMPT_HASH, review as aiReview } from "./ai.ts";
import { captureAll } from "./capture.ts";
import { galleryHtml } from "./gallery.ts";
import {
  buildPairs,
  ROUTE_ORDER,
  VERDICT_KINDS,
  verdictId,
  VERDICTS,
  type Verdict,
} from "./route.ts";
import {
  reuseSample,
  selectSample,
  summarize,
  type SampleEntry,
  type SceneSummary,
} from "./sample.ts";
import { Store } from "./store.ts";
import type { Item } from "./tags.ts";
import {
  EXAMPLE_CONFIG,
  parseTargets,
  TARGETS,
  type Config,
} from "./targets.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: "string" },
    legacy: { type: "string" },
    pass1: { type: "string" },
    pass2: { type: "string" },
    "real-root": { type: "string" },
    "keys-from": { type: "string" },
    top: { type: "string", default: "200" },
    random: { type: "string", default: "300" },
    seed: { type: "string", default: "1" },
    targets: { type: "string" },
    keys: { type: "string" },
    limit: { type: "string" },
    missing: { type: "boolean", default: false },
    concurrency: { type: "string", default: "3" },
    alike: { type: "boolean", default: false },
    target: { type: "string" },
    key: { type: "string" },
    verdict: { type: "string" },
    note: { type: "string", default: "" },
    by: { type: "string", default: "human" },
    file: { type: "string" },
    all: { type: "boolean", default: false },
  },
});

const command = positionals[0];
if (!values.dir) throw new Error("--dir is required");
const store = new Store(values.dir);

const config = (): Config & { thresholds?: Record<string, number> } => {
  if (!store.has("config.json")) {
    throw new Error(
      `Write ${store.file("config.json")}, e.g.\n${JSON.stringify(EXAMPLE_CONFIG, null, 2)}`,
    );
  }
  return store.readJson("config.json") as ReturnType<typeof config>;
};

const readSample = () => store.readJson("sample.json") as SampleEntry[];

async function* lines(file: string) {
  const rl = readline.createInterface({
    input: fs.createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const line of rl) if (line) yield JSON.parse(line);
}

const byKey = async <T>(file: string) => {
  const map = new Map<string, T>();
  for await (const record of lines(file)) map.set(record.key, record as T);
  return map;
};

const nonNegativeInt = (name: string, raw: string | undefined) => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0)
    throw new Error(`--${name} must be a non-negative integer`);
  return n;
};

const sample = async () => {
  if (!values.legacy || !values.pass1 || !values.pass2) {
    throw new Error(
      "sample needs --legacy, --pass1 and --pass2 (directories' files)",
    );
  }
  const pass1 = await byKey<{ flags: string[] }>(
    `${values.pass1}/findings.jsonl`,
  );
  const pass2 = await byKey<{
    verdict: string;
    clusters?: string[];
    pairs?: unknown[];
  }>(`${values.pass2}/findings.jsonl`);
  const examples = JSON.parse(
    fs.readFileSync(`${values.pass2}/examples.json`, "utf8"),
  );
  // The real-pow replay's changed_keys.json: every scene with a changed value.
  const realRoot = new Set<string>(
    values["real-root"]
      ? JSON.parse(fs.readFileSync(values["real-root"], "utf8")).any_changed
      : [],
  );
  const scenes: SceneSummary[] = [];
  for await (const legacy of lines(values.legacy)) {
    scenes.push(
      summarize(
        legacy,
        pass1.get(legacy.key)?.flags ?? [],
        pass2.get(legacy.key),
        realRoot.has(legacy.key),
      ),
    );
  }
  // --keys-from: the keys of an earlier run's sample.json, so a re-run
  // compares the same scenes even when the snapshot has gained some.
  const entries = values["keys-from"]
    ? reuseSample(
        scenes,
        JSON.parse(fs.readFileSync(values["keys-from"], "utf8")),
      )
    : selectSample(scenes, {
        top: nonNegativeInt("top", values.top),
        random: nonNegativeInt("random", values.random),
        seed: nonNegativeInt("seed", values.seed),
        examples,
        calibrationClusters: 3,
        examplesPerCluster: 3,
      });
  store.writeJson("sample.json", entries);
  const groups = new Map<string, number>();
  entries.forEach((e) =>
    e.groups.forEach((g) => {
      const name = g.split(":")[0];
      groups.set(name, (groups.get(name) ?? 0) + 1);
    }),
  );
  console.log(`${entries.length} scenes`, Object.fromEntries(groups));
};

const capture = async () => {
  const cfg = config();
  const targets = parseTargets(values.targets);
  let keys = readSample().map((e) => e.key);
  if (values.keys) {
    const wanted = new Set(values.keys.split(","));
    keys = keys.filter((k) => wanted.has(k));
  }
  if (values.limit) keys = keys.slice(0, nonNegativeInt("limit", values.limit));
  access.save(store, cfg, keys);
  try {
    const { commits, captured } = await captureAll(store, cfg, {
      keys,
      targets,
      missingOnly: values.missing,
      concurrency: nonNegativeInt("concurrency", values.concurrency) || 1,
      onProgress: (done, total, c) => {
        if (c.status !== "ok" || done % 25 === 0 || done === total) {
          console.log(
            `${done}/${total} ${c.target} ${c.status}${c.error ? ` ${c.error}` : ""} ${c.ms}ms`,
          );
        }
      },
    });
    console.log(`captured ${captured}`, commits);
  } finally {
    access.restore(store, cfg);
  }
};

const pairs = () => {
  const cfg = config();
  const targets = values.targets
    ? parseTargets(values.targets)
    : Object.keys(TARGETS);
  const entries = readSample();
  return buildPairs(
    store,
    entries,
    targets,
    cfg.thresholds ?? {},
    access.takenOver(
      cfg,
      entries.map((e) => e.key),
    ),
  );
};

const review = async () => {
  const cfg = config();
  const all = await pairs();
  const present = all.filter((p) => p.next);
  fs.writeFileSync(
    store.file("gallery.html"),
    galleryHtml(present, {
      showAlike: values.alike,
      appLinks: [
        {
          label: "math3d-react (local)",
          url: (p) => `${cfg.react.url}/${p.entry.key}`,
        },
        {
          label: "math3d-next (local, as captured)",
          url: (p) =>
            `${cfg.next.url}/${p.entry.key}?${TARGETS[p.target].query}`,
        },
        {
          label: "math3d.org",
          url: (p) => `https://www.math3d.org/${p.entry.key}`,
        },
      ],
    }),
  );
  const counts: Record<string, Record<string, number>> = {};
  for (const p of present) {
    counts[p.target] ??= {};
    counts[p.target][p.route] = (counts[p.target][p.route] ?? 0) + 1;
  }
  // A math3d-next capture's canvas names its backend, so a silent fallback
  // from WebGPU to WebGL2 shows here.
  const backends: Record<string, Record<string, number>> = {};
  for (const p of present) {
    const backend = p.next?.attrs?.["data-backend"];
    if (!backend) continue;
    backends[p.target] ??= {};
    backends[p.target][backend] = (backends[p.target][backend] ?? 0) + 1;
  }
  for (const [target, byRoute] of Object.entries(counts)) {
    console.log(
      target,
      ROUTE_ORDER.filter((r) => byRoute[r])
        .map((r) => `${r} ${byRoute[r]}`)
        .join(", "),
    );
    if (backends[target]) {
      console.log(
        `  backends: ${Object.entries(backends[target])
          .map(([b, n]) => `${b} ${n}`)
          .join(", ")}`,
      );
    }
  }
  console.log(`wrote ${store.file("gallery.html")}`);
};

/** Score quantiles of untagged pairs that pass 2 found equal, per target. */
const calibrate = async () => {
  const all = await pairs();
  for (const target of new Set(all.map((p) => p.target))) {
    const scores = all
      .filter(
        (p) =>
          p.target === target && !p.tags.length && p.entry.pass2 === "equal",
      )
      .flatMap((p) => (p.diff ? [p.diff.score] : []))
      .sort((a, b) => a - b);
    if (!scores.length) continue;
    const q = (f: number) =>
      scores[
        Math.min(scores.length - 1, Math.floor(f * scores.length))
      ].toFixed(3);
    console.log(
      target,
      `n=${scores.length}`,
      ["0.5", "0.75", "0.9", "0.95", "0.99"]
        .map((f) => `p${Number(f) * 100}=${q(Number(f))}`)
        .join(" "),
    );
  }
};

const isKind = (v: unknown): v is Verdict["verdict"] =>
  VERDICT_KINDS.includes(v as Verdict["verdict"]);

const verdict = async () => {
  const { target, key } = values;
  if (!target || !key || !isKind(values.verdict)) {
    throw new Error(
      `verdict needs --target, --key and --verdict (${VERDICT_KINDS.join("|")})`,
    );
  }
  const pair = (await pairs()).find(
    (p) => p.target === target && p.entry.key === key,
  );
  if (!pair) throw new Error(`No ${target} pair for that key`);
  store.append(VERDICTS, {
    id: pair.id,
    key,
    target,
    verdict: values.verdict,
    note: values.note,
    by: values.by,
    at: new Date().toISOString(),
  } satisfies Verdict);
  console.log("recorded", values.verdict);
};

/**
 * Appends the gallery's downloaded verdicts. One whose pair's images have
 * changed since it was given is skipped: it judged other screenshots.
 */
const importVerdicts = async () => {
  if (!values.file) throw new Error("import-verdicts needs --file");
  const given = JSON.parse(fs.readFileSync(values.file, "utf8")) as Omit<
    Verdict,
    "by"
  >[];
  const current = new Set(
    (await pairs()).map((p) => verdictId(p.entry.key, p.id)),
  );
  let stale = 0;
  for (const v of given) {
    if (!isKind(v.verdict)) throw new Error(`Unknown verdict ${v.verdict}`);
    if (!current.has(verdictId(v.key, v.id))) {
      stale += 1;
      continue;
    }
    store.append(VERDICTS, { ...v, by: values.by } satisfies Verdict);
  }
  console.log(`imported ${given.length - stale}, skipped ${stale} stale`);
};

/** Model review of `next:threejs` pairs; see the AI review spec. */
const aiReviewCommand = async () => {
  if (!values.legacy) throw new Error("ai-review needs --legacy");
  if (!values.keys && !values.limit && !values.all) {
    throw new Error("ai-review needs --keys, --limit or --all");
  }
  const eligible = (await pairs()).filter(
    (p) =>
      p.target === "next:threejs" &&
      p.route !== "taken_over" &&
      p.react?.status === "ok" &&
      p.next?.status === "ok",
  );
  const wanted = values.keys ? new Set(values.keys.split(",")) : undefined;
  let submit = wanted
    ? eligible.filter((p) => wanted.has(p.entry.key))
    : eligible.filter((p) => p.ai?.prompt !== PROMPT_HASH);
  if (values.limit)
    submit = submit.slice(0, nonNegativeInt("limit", values.limit));
  const keys = new Set(submit.map((p) => p.entry.key));
  const items = new Map<string, Item[]>();
  for await (const legacy of lines(values.legacy)) {
    if (keys.has(legacy.key)) items.set(legacy.key, legacy.migrated.items);
  }
  await aiReview(
    new Anthropic(),
    store,
    eligible,
    submit.map((pair) => {
      const { key } = pair.entry;
      const sceneItems = items.get(key);
      if (!sceneItems) throw new Error(`--legacy has no scene ${key}`);
      return { pair, items: sceneItems };
    }),
    { force: !!wanted },
  );
};

const commands: Record<string, () => Promise<void> | void> = {
  sample,
  capture,
  "restore-counts": () => access.restore(store, config()),
  review,
  calibrate,
  verdict,
  "import-verdicts": importVerdicts,
  "ai-review": aiReviewCommand,
};

if (!command || !commands[command]) {
  throw new Error(`Commands: ${Object.keys(commands).join(", ")}`);
}
await commands[command]();
