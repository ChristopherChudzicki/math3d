import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { assertGitignored } from "../outputDir.ts";

/**
 * The pass-3 output directory. Images are stored once by content hash;
 * captures, diffs and verdicts are append-only JSONL whose latest record for a
 * given identity wins, so a re-run only appends.
 */
export class Store {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = path.resolve(dir);
    fs.mkdirSync(path.join(this.dir, "images"), { recursive: true });
    assertGitignored(this.dir);
  }

  file(name: string) {
    return path.join(this.dir, name);
  }

  imagePath(sha: string) {
    return path.join(this.dir, "images", `${sha}.png`);
  }

  putImage(png: Buffer): string {
    const sha = createHash("sha256").update(png).digest("hex").slice(0, 32);
    const target = this.imagePath(sha);
    if (!fs.existsSync(target)) fs.writeFileSync(target, png);
    return sha;
  }

  readImage(sha: string): Buffer {
    return fs.readFileSync(this.imagePath(sha));
  }

  append(name: string, record: object) {
    fs.appendFileSync(this.file(name), `${JSON.stringify(record)}\n`);
  }

  readAll<T>(name: string): T[] {
    const file = this.file(name);
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as T);
  }

  /** The latest record per identity. */
  latest<T>(name: string, identity: (record: T) => string): Map<string, T> {
    const map = new Map<string, T>();
    for (const record of this.readAll<T>(name))
      map.set(identity(record), record);
    return map;
  }

  readJson(name: string): unknown {
    return JSON.parse(fs.readFileSync(this.file(name), "utf8"));
  }

  writeJson(name: string, value: unknown) {
    fs.writeFileSync(this.file(name), `${JSON.stringify(value, null, 2)}\n`);
  }

  has(name: string) {
    return fs.existsSync(this.file(name));
  }
}
