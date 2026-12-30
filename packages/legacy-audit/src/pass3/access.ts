import { execFileSync } from "node:child_process";
import type { Store } from "./store.ts";
import type { Config } from "./targets.ts";

/**
 * Every capture GETs the scene, which bumps `times_accessed` on its
 * LegacyScene and Scene rows. `access_counts.json` keeps each key's count from
 * before its first capture, never overwritten, and `restore` writes them back.
 */
type Counts = Record<string, { legacy: number | null; scene: number | null }>;

const FILE = "access_counts.json";
const KEY = /^[A-Za-z0-9_-]+$/;

type Db = Pick<Config, "composeFile" | "database">;

const psql = ({ composeFile, database = "math3d" }: Db, sql: string) =>
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      composeFile,
      "exec",
      "-T",
      "db",
      "psql",
      "-U",
      "docker",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-c",
      sql,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ).trim();

const quoted = (keys: string[]) =>
  keys
    .map((key) => {
      if (!KEY.test(key)) throw new Error(`Unexpected scene key: ${key}`);
      return `'${key}'`;
    })
    .join(",");

const read = (db: Db, table: string, keys: string[]) => {
  const out = psql(
    db,
    `SELECT coalesce(json_object_agg(key, times_accessed), '{}') FROM ${table} WHERE key IN (${quoted(keys)})`,
  );
  return JSON.parse(out) as Record<string, number>;
};

/** Records the counts of keys not already recorded. */
export const save = (store: Store, db: Db, keys: string[]) => {
  const counts: Counts = store.has(FILE)
    ? (store.readJson(FILE) as Counts)
    : {};
  const fresh = keys.filter((key) => !(key in counts));
  if (!fresh.length) return;
  const legacy = read(db, "scenes_legacyscene", fresh);
  if (!Object.keys(legacy).length) {
    throw new Error(
      `None of ${fresh.length} keys is in scenes_legacyscene of database ${db.database ?? "math3d"}; set "database" in config.json`,
    );
  }
  const scene = read(db, "scenes_scene", fresh);
  for (const key of fresh) {
    counts[key] = { legacy: legacy[key] ?? null, scene: scene[key] ?? null };
  }
  store.writeJson(FILE, counts);
};

/**
 * A Scene row the first capture created gets the legacy count, which is what
 * migrate_scene carries over to it.
 */
export const restore = (store: Store, db: Db) => {
  if (!store.has(FILE)) return;
  const counts = store.readJson(FILE) as Counts;
  const rows = (pick: (c: Counts[string]) => number | null) =>
    Object.entries(counts)
      .map(([key, c]) => [key, pick(c)] as const)
      .filter((row): row is readonly [string, number] => row[1] !== null);
  const update = (table: string, values: (readonly [string, number])[]) => {
    if (!values.length) return;
    quoted(values.map(([key]) => key));
    const list = values.map(([key, n]) => `('${key}', ${Math.trunc(n)})`);
    psql(
      db,
      `UPDATE ${table} AS t SET times_accessed = v.n FROM (VALUES ${list.join(",")}) AS v(key, n) WHERE t.key = v.key`,
    );
  };
  update(
    "scenes_legacyscene",
    rows((c) => c.legacy),
  );
  update(
    "scenes_scene",
    rows((c) => c.scene ?? c.legacy),
  );
};

/**
 * Keys whose Scene row is taken over (`is_legacy` false): a seed file owns its
 * content, so math3d-next serves it instead of translating the legacy scene.
 */
export const takenOver = (db: Db, keys: string[]) =>
  new Set(
    psql(
      db,
      `SELECT key FROM scenes_scene WHERE NOT is_legacy AND key IN (${quoted(keys)})`,
    )
      .split("\n")
      .filter(Boolean),
  );
