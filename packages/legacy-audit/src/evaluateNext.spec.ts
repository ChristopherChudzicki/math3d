/**
 * Legacy audit, pass 2a: runs evaluateNext.ts over every migrated scene.
 *
 * Input: LEGACY_EVAL_NEXT_IN, legacy.jsonl from export_legacy_audit. Output:
 * LEGACY_EVAL_NEXT_OUT, one line per input line, each tagged with the sha256
 * of its input line, which pass 2c checks against its own input.
 * LEGACY_EVAL_NEXT_LIMIT stops after that many scenes.
 *
 * With LEGACY_EVAL_NEXT_CONVENTION, a key of CONVENTIONS, this is a replay: it
 * evaluates with that math3d-react convention swapped in, and writes only the
 * scenes that use one of its triggers, each tagged with the convention.
 *
 * Skipped when no LEGACY_EVAL_NEXT_* variable is set.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CONVENTIONS, type Convention } from "./conventions";
import { evaluateScene, usesAny } from "./evaluateNext";

const configured = Object.keys(process.env).some((k) =>
  k.startsWith("LEGACY_EVAL_NEXT_"),
);
const input = process.env.LEGACY_EVAL_NEXT_IN;
const output = process.env.LEGACY_EVAL_NEXT_OUT;
if (configured && (!input || !output)) {
  throw new Error("Set both LEGACY_EVAL_NEXT_IN and LEGACY_EVAL_NEXT_OUT");
}
if (input && output && path.resolve(input) === path.resolve(output)) {
  throw new Error("LEGACY_EVAL_NEXT_OUT would overwrite LEGACY_EVAL_NEXT_IN");
}
const rawLimit = process.env.LEGACY_EVAL_NEXT_LIMIT;
const limit = rawLimit === undefined ? Infinity : Number(rawLimit);
if (rawLimit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
  throw new Error(`LEGACY_EVAL_NEXT_LIMIT must be a positive integer`);
}
const convention = process.env.LEGACY_EVAL_NEXT_CONVENTION as
  Convention | undefined;
if (convention && !Object.hasOwn(CONVENTIONS, convention)) {
  throw new Error(`Unknown LEGACY_EVAL_NEXT_CONVENTION: ${convention}`);
}
const replay = convention ? CONVENTIONS[convention] : undefined;

describe.skipIf(!configured)("legacy evaluation, math3d-next", () => {
  let undo = () => {};
  beforeAll(() => {
    // parser/src/evaluate.ts warns on every mathjs error.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    if (replay) undo = replay.install();
  });
  afterAll(() => {
    undo();
    vi.restoreAllMocks();
  });

  it("evaluates every scene", async () => {
    const fd = fs.openSync(output!, "w");
    const lines = readline.createInterface({
      input: fs.createReadStream(input!),
      crlfDelay: Infinity,
    });
    const start = Date.now();
    let read = 0;
    let written = 0;
    let crashes = 0;
    // eslint-disable-next-line no-restricted-syntax
    for await (const line of lines) {
      if (read >= limit) break;
      if (line) {
        read += 1;
        if (read % 1000 === 0) {
          process.stderr.write(
            `${read} scenes, ${((Date.now() - start) / 1000).toFixed(0)}s\n`,
          );
        }
        const scene = JSON.parse(line);
        const migrateError = scene.migrate_error;
        if (
          !replay ||
          (!migrateError && usesAny(scene.migrated, replay.triggers))
        ) {
          let record: object;
          try {
            record = migrateError
              ? {
                  crashed: `migrate_error: ${migrateError.type}: ${migrateError.message}`,
                  items: {},
                }
              : { crashed: null, items: evaluateScene(scene.migrated) };
          } catch (err) {
            crashes += 1;
            record = { crashed: (err as Error).message, items: {} };
          }
          const out = {
            key: scene.key,
            legacy_sha256: createHash("sha256").update(line).digest("hex"),
            ...(convention && { convention }),
            ...record,
          };
          fs.writeSync(fd, `${JSON.stringify(out)}\n`);
          written += 1;
        }
      }
    }
    lines.close();
    fs.closeSync(fd);
    process.stderr.write(
      `done: ${written} written of ${read} scenes, ${crashes} crashed, ${((Date.now() - start) / 1000).toFixed(1)}s\n`,
    );
    expect(written).toBeGreaterThan(0);
  }, 3_600_000);
});
