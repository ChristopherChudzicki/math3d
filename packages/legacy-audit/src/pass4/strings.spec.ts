/**
 * Legacy audit, pass 4, step 1: the distinct strings in translated scenes'
 * math fields (docs/reports/legacy-audit/2026-12-08-pass4-spec.md).
 *
 * Reads legacy.jsonl from export_legacy_audit in PASS4_DIR and writes
 * strings.jsonl beside it, one line per distinct string, most-viewed first.
 * Skipped unless PASS4_DIR is set.
 */
import * as fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { MathItemPatch } from "@math3d/mathitem-configs";
import { dirFile, readJsonl, type StringEntry } from "./io";
import { mathStrings, type Role } from "./strings";

/** The most-viewed scenes a string appears in, kept per string. */
const TOP = 5;

type Entry = Omit<StringEntry, "roles" | "fields"> & {
  roles: Set<Role>;
  fields: Map<string, number>;
};

type LegacyScene = {
  key: string;
  times_accessed: number | null;
  migrated: { items: MathItemPatch[] } | null;
};

describe.skipIf(!process.env.PASS4_DIR)("pass 4: math strings", () => {
  it("collects every distinct string", async () => {
    const entries = new Map<string, Entry>();
    let scenes = 0;
    await readJsonl(dirFile("legacy.jsonl"), (row) => {
      const scene = row as LegacyScene;
      if (!scene.migrated) return;
      scenes += 1;
      const weight = scene.times_accessed ?? 0;
      const seen = new Set<string>();
      mathStrings(scene.migrated.items).forEach((o) => {
        let entry = entries.get(o.latex);
        if (!entry) {
          entry = {
            latex: o.latex,
            roles: new Set(),
            scenes: 0,
            weight: 0,
            occurrences: 0,
            fields: new Map(),
            top: [],
          };
          entries.set(o.latex, entry);
        }
        entry.roles.add(o.role);
        entry.occurrences += 1;
        const field = `${o.type}.${o.path.replace(/\.\d+/g, ".n")}`;
        entry.fields.set(field, (entry.fields.get(field) ?? 0) + 1);
        if (seen.has(o.latex)) return;
        seen.add(o.latex);
        entry.scenes += 1;
        entry.weight += weight;
        const { top } = entry;
        if (top.length < TOP || weight > top[top.length - 1].times_accessed) {
          top.push({
            key: scene.key,
            times_accessed: weight,
            itemId: o.itemId,
            type: o.type,
            path: o.path,
          });
          top.sort((a, b) => b.times_accessed - a.times_accessed);
          top.length = Math.min(top.length, TOP);
        }
      });
    });
    const sorted = [...entries.values()].sort((a, b) => b.weight - a.weight);
    const fd = fs.openSync(dirFile("strings.jsonl"), "w");
    sorted.forEach((e) => {
      fs.writeSync(
        fd,
        `${JSON.stringify({
          ...e,
          roles: [...e.roles].sort(),
          fields: Object.fromEntries(e.fields),
        })}\n`,
      );
    });
    fs.closeSync(fd);
    process.stderr.write(
      `${scenes} scenes, ${sorted.length} distinct strings\n`,
    );
    expect(sorted.length).toBeGreaterThan(0);
  }, 3_600_000);
});
