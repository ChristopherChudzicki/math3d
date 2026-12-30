/**
 * Legacy audit, pass 4: the files the three steps pass along, all in one
 * directory, PASS4_DIR (docs/reports/legacy-audit/2026-12-08-pass4-spec.md).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import type { MathItemPatch } from "@math3d/mathitem-configs";
import { assertGitignored } from "../outputDir.ts";
import type { Read } from "./page/api.ts";
import type { Role } from "./strings.ts";

/** A line of legacy.jsonl, as far as pass 4 reads it. */
export type LegacyScene = {
  key: string;
  times_accessed: number | null;
  migrated: { items: MathItemPatch[] } | null;
};

/** A line of strings.jsonl. */
export type StringEntry = {
  latex: string;
  roles: Role[];
  scenes: number;
  weight: number;
  occurrences: number;
  /** Occurrences per `<type>.<property path>`. */
  fields: Record<string, number>;
  top: {
    key: string;
    times_accessed: number;
    itemId: string;
    type: string;
    path: string;
  }[];
};

/** Where an edit is made: the field's ends, or the start of an argument. */
export type Where = "end" | "start" | "argument";

export type Edit = Read & {
  /** The caret's offset before the edit. */
  caret: number | "end";
  where: Where;
  /** Both keys fired their input event in time. */
  settled: boolean;
};

/** A line of roundtrip.jsonl. */
export type RoundTrip = {
  latex: string;
  load?: { value: string; errors: string[] };
  edits?: Edit[];
  failure?: string;
};

let checked = false;

export const dirFile = (name: string) => {
  const dir = process.env.PASS4_DIR;
  if (!dir) throw new Error("Set PASS4_DIR");
  if (!checked) {
    assertGitignored(dir);
    checked = true;
  }
  return path.join(dir, name);
};

export const readJsonl = async (file: string, each: (row: unknown) => void) => {
  const lines = readline.createInterface({
    input: fs.createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const line of lines) if (line) each(JSON.parse(line));
};
