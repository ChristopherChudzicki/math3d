// Writes the legacy translator's table of what MathLive writes for each
// non-ASCII character: webserver/scenes/legacy_scene_utils/mathlive_symbols.json.
// MathLive exports no such table, so this asks a real <math-field>: set the
// character as the value, read it back with getValue("latex-unstyled").
//
// MathLive keeps mathematical alphanumerics (𝛼, 𝑡) as written, so each is
// folded to its NFKC form (α, t) before MathLive is asked. Full-width ASCII,
// which MathLive keeps as written, becomes its NFKC form directly: MathLive
// would read the folded { or ^ as LaTeX. Wider NFKC would also fold ² to 2 and
// ℯ to e, which change meaning.
//
// A Unicode space (category Z) that MathLive drops becomes a space: the parser
// reads it as one, and dropping it would join two names.
//
// Run after a MathLive upgrade, from packages/app-tests-e2e, with Playwright's
// Chromium installed: node scripts/mathlive_symbol_table.mjs
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const OUT = new URL(
  "../../../webserver/scenes/legacy_scene_utils/mathlive_symbols.json",
  import.meta.url,
);
const RANGES = [
  [0x80, 0xd7ff],
  [0xf900, 0xfffd],
  [0x10000, 0x1ffff],
];
const ALPHANUMERICS = [0x1d400, 0x1d7ff];
const FULL_WIDTH = [0xff01, 0xff5e];
// NFKC folds a Greek variant (𝜛, 𝜙) to the plain letter (π, φ), whose command
// differs; fold it to the variant (ϖ, ϕ) instead. Each of the five Greek styles
// from U+1D6A8 has 58 characters, with the variants at these offsets.
const GREEK = 0x1d6a8;
const GREEK_VARIANTS = {
  17: "ϴ",
  52: "ϵ",
  53: "ϑ",
  54: "ϰ",
  55: "ϕ",
  56: "ϱ",
  57: "ϖ",
};

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<math-field id=mf></math-field>");
// By file path: from 0.112 MathLive's `exports` block Node, so
// `require.resolve("@math3d/math-live")` throws. `fonts.css` is still exported.
const packageDir = path.dirname(require.resolve("@math3d/math-live/fonts.css"));
await page.addScriptTag({ path: path.join(packageDir, "mathlive.min.js") });
await page.waitForFunction(() => document.getElementById("mf").setValue);

const symbols = await page.evaluate(
  ([ranges, alphanumerics, fullWidth, greek, variants]) => {
    const mf = document.getElementById("mf");
    const within = (cp, [lo, hi]) => cp >= lo && cp <= hi;
    const write = (cp) => {
      const ch = String.fromCodePoint(cp);
      if (within(cp, fullWidth)) return ch.normalize("NFKC");
      let text = ch;
      if (within(cp, [greek, greek + 5 * 58 - 1])) {
        text = variants[(cp - greek) % 58] ?? ch.normalize("NFKC");
      } else if (within(cp, alphanumerics)) {
        text = ch.normalize("NFKC");
      }
      mf.setValue(text);
      const latex = mf.getValue("latex-unstyled");
      return latex === "" && /\p{Z}/u.test(ch) ? " " : latex;
    };
    const out = {};
    for (const [lo, hi] of ranges) {
      for (let cp = lo; cp <= hi; cp += 1) {
        const ch = String.fromCodePoint(cp);
        if (!/\p{Cc}|\p{Cs}|\p{Co}|\p{Cn}/u.test(ch)) {
          const latex = write(cp);
          if (latex !== ch && /^[\x20-\x7e]*$/.test(latex)) out[ch] = latex;
        }
      }
    }
    return out;
  },
  [RANGES, ALPHANUMERICS, FULL_WIDTH, GREEK, GREEK_VARIANTS],
);
const mathlive = await page.evaluate(() => window.MathfieldElement.version);
await browser.close();

const sorted = Object.fromEntries(
  Object.entries(symbols).sort(
    ([a], [b]) => a.codePointAt(0) - b.codePointAt(0),
  ),
);
writeFileSync(
  OUT,
  `${JSON.stringify({ mathlive, symbols: sorted }, null, 2)}\n`,
);
console.log(`MathLive ${mathlive}: ${Object.keys(sorted).length} characters`);
