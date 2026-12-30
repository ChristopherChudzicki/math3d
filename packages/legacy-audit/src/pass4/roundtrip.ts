/**
 * Legacy audit, pass 4, step 2: loads each string into the app's own math
 * field in a browser and reads it back, untouched and after a minimal edit at
 * each end and at the start of each argument
 * (docs/reports/legacy-audit/2026-12-08-pass4-spec.md).
 *
 *   PASS4_DIR=<dir> yarn pass4 [--limit n] [--concurrency n]
 *
 * Reads strings.jsonl and appends to roundtrip.jsonl in PASS4_DIR, skipping
 * strings already there, except failures, so an interrupted run resumes. A
 * later line for a string replaces an earlier one.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Page } from "@playwright/test";
import { createServer } from "vite";
import {
  dirFile,
  readJsonl,
  type Edit,
  type RoundTrip,
  type Where,
} from "./io.ts";
import type { Read } from "./page/api.ts";

const { values } = parseArgs({
  options: {
    limit: { type: "string" },
    concurrency: { type: "string", default: "12" },
  },
});
const positiveInt = (name: string, raw: string) => {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new Error(`--${name} must be a positive integer`);
  }
  return Number(raw);
};
const limit = values.limit ? positiveInt("limit", values.limit) : Infinity;
const concurrency = positiveInt("concurrency", values.concurrency);
const stringsFile = dirFile("strings.jsonl");
const outFile = dirFile("roundtrip.jsonl");

const TIMEOUT_MS = 10_000;
const INPUT_TIMEOUT_MS = 1_000;
const APP_SRC = path.resolve(import.meta.dirname, "../../../app/src");

const load = (page: Page, latex: string, caret: number | "end") =>
  page.evaluate(([l, c]) => window.pass4.load(l, c), [latex, caret] as const);

/**
 * Types a character at the caret and deletes it, as a user's smallest edit.
 * A digit, because no inline shortcut ends in one.
 */
const edit = async (
  page: Page,
  latex: string,
  caret: number | "end",
  where: Where,
): Promise<Edit> => {
  await load(page, latex, caret);
  // MathLive fires `input` after the key event returns.
  const inputs = (n: number) =>
    page.evaluate(([k, ms]) => window.pass4.inputs(k, ms), [
      n,
      INPUT_TIMEOUT_MS,
    ] as const);
  await page.keyboard.type("1");
  const typed = await inputs(1);
  await page.keyboard.press("Backspace");
  const deleted = await inputs(typed ? 2 : 1);
  const read = await page.evaluate<Read>(() => window.pass4.read());
  return { ...read, caret, where, settled: typed && deleted };
};

/** Rejects after TIMEOUT_MS: a step stuck on a broken page. */
const withTimeout = async <T>(promise: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const roundTrip = async (page: Page, latex: string): Promise<RoundTrip> => {
  const loaded = await withTimeout(load(page, latex, "end"));
  const args = await withTimeout(page.evaluate(() => window.pass4.arguments()));
  const edits = [
    await withTimeout(edit(page, latex, "end", "end")),
    await withTimeout(edit(page, latex, 0, "start")),
  ];
  for (const offset of args) {
    edits.push(await withTimeout(edit(page, latex, offset, "argument")));
  }
  return { latex, load: loaded, edits };
};

const main = async () => {
  const done = new Set<string>();
  if (fs.existsSync(outFile)) {
    await readJsonl(outFile, (row) => {
      const r = row as RoundTrip;
      if (!r.failure) done.add(r.latex);
    });
  }
  const todo: string[] = [];
  await readJsonl(stringsFile, (row) => {
    const s = row as { latex: string };
    if (todo.length < limit && !done.has(s.latex)) todo.push(s.latex);
  });
  console.error(`${done.size} done, ${todo.length} to go`);

  const server = await createServer({
    configFile: false,
    root: path.join(import.meta.dirname, "page"),
    resolve: { alias: { "@": APP_SRC } },
    logLevel: "warn",
    server: {
      port: 0,
      fs: { allow: [path.resolve(APP_SRC, "../../..")] },
      // A reload mid-run would destroy every page's state.
      hmr: false,
      watch: null,
    },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("The Vite server has no local URL");
  const browser = await chromium.launch();
  const out = fs.openSync(outFile, "a");
  const start = Date.now();
  let next = 0;
  let finished = 0;

  const openPage = async () => {
    const page = await browser.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.pass4?.ready, null, {
      timeout: 60_000,
    });
    // A fresh page drops its first keystroke.
    for (let i = 0; i < 5; i += 1) {
      if ((await edit(page, "x", "end", "end")).settled) return page;
    }
    throw new Error("The page never settled an edit");
  };

  const worker = async () => {
    let page = await openPage();
    while (next < todo.length) {
      const latex = todo[next];
      next += 1;
      let result: RoundTrip;
      try {
        result = await roundTrip(page, latex);
      } catch (err) {
        result = { latex, failure: (err as Error).message.split("\n")[0] };
        await page.close().catch(() => {});
        page = await openPage();
      }
      fs.writeSync(out, `${JSON.stringify(result)}\n`);
      finished += 1;
      if (finished % 2000 === 0) {
        const s = (Date.now() - start) / 1000;
        console.error(`${finished}/${todo.length}, ${s.toFixed(0)}s`);
      }
    }
    await page.close();
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  fs.closeSync(out);
  await browser.close();
  await server.close();
  console.error(
    `${finished} strings in ${((Date.now() - start) / 1000).toFixed(0)}s`,
  );
};

await main();
