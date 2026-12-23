import type { MathfieldElement, Selector } from "mathlive";
import { expect } from "@playwright/test";
import { checkGrammar } from "@math3d/math-grammar";
import { test } from "@/fixtures/users";
import { focusEmptyCoords } from "@/utils/mathfield";
import { getLatex } from "@/utils/selectors";

/*
 * ADR-0014's rule for the editor: nothing done in the app's math field ends
 * with a value outside the stored-math grammar.
 */

/** Runs `step` on each item, one after another. */
const inTurn = <T>(items: readonly T[], step: (item: T) => Promise<void>) =>
  items.reduce((done, item) => done.then(() => step(item)), Promise.resolve());

const isInGrammar = (latex: string) => checkGrammar(latex).ok;

test("A typed 1e3 stays as typed", async ({ page, prepareScene }) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("1e3");
  // MathLive's rewrite to "1\times10^{3}" comes a second after the last digit.
  await page.waitForTimeout(1200);
  expect(await mf.evaluate(getLatex)).toBe("1e3");
  // Or at the next key that isn't a digit.
  await mf.press("Shift+Equal");
  await expect.poll(() => mf.evaluate(getLatex)).toBe("1e3+");
});

test("No key binding's command writes text outside the grammar", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  const bindings = await mf.evaluate((el: MathfieldElement) =>
    el.keybindings.map(({ key, command }) => ({ key, command })),
  );
  // Each start, with the atom the caret follows (none: the field's start).
  const starts = [
    { latex: "", after: "" },
    { latex: "x", after: "x" },
    {
      latex: String.raw`\begin{cases}a&b\\c&\text{otherwise}\end{cases}`,
      after: "a",
    },
  ];
  const runs = bindings
    // These reach outside the field: the clipboard, speech, a menu, a keyboard.
    .filter(({ command }) => !/Clipboard|^speak|^toggle/.test(`${command}`))
    .flatMap((binding) => starts.map((start) => ({ ...binding, ...start })));
  const written: string[] = [];
  const outside: string[] = [];
  await inTurn(runs, async ({ key, command, latex, after }) => {
    const value = await mf.evaluate(
      async (el: MathfieldElement, run) => {
        el.setValue(run.latex);
        const offsets = Array.from({ length: el.lastOffset + 1 }, (_, i) => i);
        Object.assign(el, {
          position:
            offsets.find((o) => el.getElementInfo(o)?.latex === run.after) ?? 0,
          // An earlier command may have switched it.
          mode: "math",
        });
        // Moving up or down needs the new value drawn.
        await new Promise(requestAnimationFrame);
        el.executeCommand(run.command as Selector);
        return el.getValue();
      },
      { command, latex, after },
    );
    written.push(value);
    if (!isInGrammar(value)) {
      outside.push(`${key} (${command}) after "${latex}" gives ${value}`);
    }
  });
  // alt+p, so the commands above did run.
  expect(written).toContain(String.raw`x\pi`);
  expect(outside).toEqual([]);
});
