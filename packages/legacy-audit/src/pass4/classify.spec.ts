/**
 * Legacy audit, pass 4, step 3: classifies each round trip, counts the scenes
 * and weight behind each class, and evaluates the scenes of each candidate
 * meaning change before and after the edit
 * (docs/reports/legacy-audit/2026-12-08-pass4-spec.md).
 *
 * Reads legacy.jsonl, strings.jsonl and roundtrip.jsonl in PASS4_DIR and
 * writes beside them classes.jsonl (every string that isn't identical, or
 * carries a flag) and summary.json. Skipped unless PASS4_DIR is set.
 */
import * as fs from "node:fs";
import { afterAll, assert, beforeAll, describe, expect, it, vi } from "vitest";
import type { MathItemPatch } from "@math3d/mathitem-configs";
import { nonAsciiChars } from "@math3d/parser";
import { evaluateScene } from "../evaluateNext";
import {
  CANDIDATE,
  CLASSES,
  classify,
  dropsLogBase,
  FLAGS,
  rewrittenChars,
  type Verdict,
} from "./classify";
import { dirFile, readJsonl, type RoundTrip, type StringEntry } from "./io";
import { mathStrings } from "./strings";

/** Scenes evaluated per candidate string, most-viewed first. */
const EVAL_SCENES = 3;
/** Examples kept per class and change signature. */
const SIGNATURES = 40;

type Occurrence = {
  key: string;
  times_accessed: number;
  items: MathItemPatch[];
  itemId: string;
  path: string;
};

const setPath = (
  obj: Record<string, unknown>,
  keys: string[],
  value: string,
) => {
  const [head, ...rest] = keys;
  if (!rest.length) {
    // eslint-disable-next-line no-param-reassign
    obj[head] = value;
  } else {
    setPath(obj[head] as Record<string, unknown>, rest, value);
  }
};

const withEdited = (o: Occurrence, edited: string): MathItemPatch[] =>
  o.items.map((item) => {
    if (item.id !== o.itemId) return item;
    const copy = structuredClone(item);
    setPath(copy.properties, o.path.split("."), edited);
    return copy;
  });

type SceneResult = ReturnType<typeof evaluateScene>;
/** The fields whose status or value differ; two errors count as alike. */
const differingFields = (a: SceneResult, b: SceneResult): string[] =>
  Object.keys(a).flatMap((itemId) =>
    Object.keys(a[itemId]).flatMap((field) => {
      const x = a[itemId][field];
      const y = b[itemId]?.[field];
      if (!y) return [`${itemId}.${field}`];
      if (x.status !== "ok" && y.status !== "ok") return [];
      const same =
        x.status === y.status &&
        JSON.stringify(x.value) === JSON.stringify(y.value);
      return same ? [] : [`${itemId}.${field}: ${x.status} → ${y.status}`];
    }),
  );

/** Strings and scenes per key: a class, a flag or a cause. */
class Tallies {
  readonly rows: Record<
    string,
    { strings: number; occurrences: number; scenes: number; weight: number }
  > = {};

  constructor(keys: readonly string[] = []) {
    keys.forEach((k) => this.row(k));
  }

  private row(key: string) {
    this.rows[key] ??= { strings: 0, occurrences: 0, scenes: 0, weight: 0 };
    return this.rows[key];
  }

  addString(key: string, s: StringEntry) {
    const row = this.row(key);
    row.strings += 1;
    row.occurrences += s.occurrences;
  }

  /** Counts a scene once under each of `keys`. */
  addScene(keys: Set<string>, weight: number) {
    keys.forEach((k) => {
      const row = this.row(k);
      row.scenes += 1;
      row.weight += weight;
    });
  }
}

type LegacyScene = {
  key: string;
  times_accessed: number | null;
  migrated: { items: MathItemPatch[] } | null;
};

describe.skipIf(!process.env.PASS4_DIR)("pass 4: classify", () => {
  beforeAll(() => {
    // parser/src/evaluate.ts warns on every mathjs error.
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("classifies every round trip", async () => {
    const started = Date.now();
    const strings = new Map<string, StringEntry>();
    await readJsonl(dirFile("strings.jsonl"), (row) => {
      const s = row as StringEntry;
      strings.set(s.latex, s);
    });
    const verdicts = new Map<string, Verdict>();
    const edits = { ends: 0, argument: 0 };
    // Non-ASCII characters some edit writes back as something else.
    const rewritten = new Set<string>();
    // Strings where an edit deletes a `\log` base, left out of the classes.
    const logBase = new Set<string>();
    await readJsonl(dirFile("roundtrip.jsonl"), (row) => {
      const rt = row as RoundTrip;
      const s = strings.get(rt.latex);
      if (!s) return;
      verdicts.set(rt.latex, classify(s, rt));
      rt.edits?.forEach((e) => {
        edits[e.where === "argument" ? "argument" : "ends"] += 1;
        if (e.stored === null) return;
        if (dropsLogBase(s.latex, e.stored)) logBase.add(s.latex);
        rewrittenChars(s.latex, e.stored).forEach((c) => rewritten.add(c));
      });
    });
    const missing = strings.size - verdicts.size;
    const stringOf = ({ latex }: Verdict) => {
      const entry = strings.get(latex);
      assert(entry);
      return entry;
    };

    // Non-ASCII characters MathLive keeps as they are, per string.
    const keptChars = new Map<string, string[]>();
    const byKept = new Tallies();
    verdicts.forEach((v) => {
      const chars = nonAsciiChars(v.latex).filter((c) => !rewritten.has(c));
      if (!chars.length) return;
      v.flags.push("non_ascii_kept");
      keptChars.set(v.latex, chars);
      chars.forEach((c) => byKept.addString(c, stringOf(v)));
    });

    const byClass = new Tallies(CLASSES);
    const byClassEnds = new Tallies(CLASSES);
    const byFlag = new Tallies(FLAGS);
    const byCause = new Tallies();
    const byCauseEnds = new Tallies();
    const crossTab: Record<string, number> = {};
    // Strings per MathLive error code.
    const errorCodes: Record<string, number> = {};
    verdicts.forEach((v) => {
      const s = stringOf(v);
      byClass.addString(v.class, s);
      byClassEnds.addString(v.ends.class, s);
      v.causes?.forEach((c) => byCause.addString(c, s));
      v.ends.causes?.forEach((c) => byCauseEnds.addString(c, s));
      v.flags.forEach((f) => {
        byFlag.addString(f, s);
        crossTab[`${f}|${v.class}`] = (crossTab[`${f}|${v.class}`] ?? 0) + 1;
      });
      new Set(v.errors.map((e) => e.split(":")[0])).forEach((code) => {
        errorCodes[code] = (errorCodes[code] ?? 0) + 1;
      });
    });

    // Scenes and weight per class, flag and cause, each scene once; and the
    // candidates' scenes.
    const occurrences = new Map<string, Occurrence[]>();
    const atRisk = { scenes: 0, weight: 0 };
    const atRiskEnds = { scenes: 0, weight: 0 };
    const plainBracketOutsideCamera = { scenes: 0, weight: 0 };
    let scenes = 0;
    let totalWeight = 0;
    await readJsonl(dirFile("legacy.jsonl"), (row) => {
      const scene = row as LegacyScene;
      if (!scene.migrated) return;
      const { items } = scene.migrated;
      scenes += 1;
      const weight = scene.times_accessed ?? 0;
      totalWeight += weight;
      const classes = new Set<string>();
      const classesEnds = new Set<string>();
      const flags = new Set<string>();
      const sceneCauses = new Set<string>();
      const sceneCausesEnds = new Set<string>();
      const sceneKept = new Set<string>();
      let outsideCamera = false;
      mathStrings(items).forEach((o) => {
        const v = verdicts.get(o.latex);
        if (!v) return;
        classes.add(v.class);
        classesEnds.add(v.ends.class);
        v.flags.forEach((f) => flags.add(f));
        v.causes?.forEach((c) => sceneCauses.add(c));
        v.ends.causes?.forEach((c) => sceneCausesEnds.add(c));
        keptChars.get(o.latex)?.forEach((c) => sceneKept.add(c));
        if (o.type !== "CAMERA" && v.flags.includes("plain_bracket")) {
          outsideCamera = true;
        }
        // Evaluated only where the string has a role that gives its class.
        if (!CANDIDATE.includes(v.class) || !v.roles?.includes(o.role)) return;
        const list = occurrences.get(o.latex) ?? [];
        if (list.some((x) => x.key === scene.key)) return;
        list.push({
          key: scene.key,
          times_accessed: weight,
          items,
          itemId: o.itemId,
          path: o.path,
        });
        list.sort((a, b) => b.times_accessed - a.times_accessed);
        list.length = Math.min(list.length, EVAL_SCENES);
        occurrences.set(o.latex, list);
      });
      const addTo = (total: typeof atRisk, yes: boolean) => {
        if (!yes) return;
        // eslint-disable-next-line no-param-reassign
        total.scenes += 1;
        // eslint-disable-next-line no-param-reassign
        total.weight += weight;
      };
      addTo(
        atRisk,
        CANDIDATE.some((c) => classes.has(c)),
      );
      addTo(
        atRiskEnds,
        CANDIDATE.some((c) => classesEnds.has(c)),
      );
      addTo(plainBracketOutsideCamera, outsideCamera);
      byClass.addScene(classes, weight);
      byClassEnds.addScene(classesEnds, weight);
      byFlag.addScene(flags, weight);
      byCause.addScene(sceneCauses, weight);
      byCauseEnds.addScene(sceneCausesEnds, weight);
      byKept.addScene(sceneKept, weight);
    });

    // Evaluate each candidate's scenes as stored and as its worst edit
    // leaves them.
    const evaluation = { strings_differ: 0, strings_same: 0, crashed: 0 };
    occurrences.forEach((list, latex) => {
      const v = verdicts.get(latex);
      assert(v);
      const { edited } = v;
      if (edited === undefined) return;
      v.evaluated = list.map((o) => {
        let differs: string[];
        try {
          differs = differingFields(
            evaluateScene({ items: o.items }),
            evaluateScene({ items: withEdited(o, edited) }),
          );
        } catch (err) {
          evaluation.crashed += 1;
          differs = [`crash: ${(err as Error).message}`];
        }
        return {
          key: o.key,
          times_accessed: o.times_accessed,
          itemId: o.itemId,
          path: o.path,
          differs,
        };
      });
      if (v.evaluated.some((e) => e.differs.length)) {
        evaluation.strings_differ += 1;
      } else {
        evaluation.strings_same += 1;
      }
    });

    // The heaviest change signatures per class.
    type Group = {
      signature: string;
      strings: number;
      weight: number;
      example: string;
    };
    const signatures: Record<string, Group[]> = {};
    CLASSES.filter((c) => c !== "identical").forEach((c) => {
      const groups = new Map<string, Group>();
      verdicts.forEach((v) => {
        if (v.class !== c) return;
        const sig = v.signature ?? "(none)";
        const g = groups.get(sig) ?? {
          signature: sig,
          strings: 0,
          weight: 0,
          example: v.latex,
        };
        g.strings += 1;
        g.weight += v.weight;
        groups.set(sig, g);
      });
      signatures[c] = [...groups.values()]
        .sort((a, b) => b.weight - a.weight)
        .slice(0, SIGNATURES);
    });

    const fd = fs.openSync(dirFile("classes.jsonl"), "w");
    [...verdicts.values()]
      .filter((v) => v.class !== "identical" || v.flags.length)
      .sort((a, b) => b.weight - a.weight)
      .forEach((v) => fs.writeSync(fd, `${JSON.stringify(v)}\n`));
    fs.closeSync(fd);
    const summary = {
      scenes,
      weight: totalWeight,
      strings: strings.size,
      missing,
      edits,
      byClass: byClass.rows,
      byClassEnds: byClassEnds.rows,
      byFlag: byFlag.rows,
      plainBracketOutsideCamera,
      byCause: byCause.rows,
      byCauseEnds: byCauseEnds.rows,
      atRisk,
      atRiskEnds,
      crossTab,
      evaluation,
      errorCodes,
      logBaseStrings: logBase.size,
      nonAscii: {
        rewritten: [...rewritten].sort(),
        kept: Object.fromEntries(
          Object.entries(byKept.rows).sort((a, b) => b[1].weight - a[1].weight),
        ),
      },
      signatures,
      seconds: Math.round((Date.now() - started) / 1000),
    };
    fs.writeFileSync(
      dirFile("summary.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    );
    process.stderr.write(
      `${JSON.stringify({ atRisk, atRiskEnds, byCause: byCause.rows, evaluation }, null, 1)}\n`,
    );
    expect(verdicts.size).toBeGreaterThan(0);
  }, 7_200_000);
});
