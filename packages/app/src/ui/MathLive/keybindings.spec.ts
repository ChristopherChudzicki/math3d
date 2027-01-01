import { beforeAll, expect, test } from "vitest";
import type { MathfieldElement, Selector } from "@math3d/math-live";
import { checkGrammar } from "@math3d/math-grammar";
import mountRealMathfield from "@/test_util/realMathfield";
import { grammarKeybindings } from "./keybindings";

let field: MathfieldElement;

beforeAll(() => {
  field = mountRealMathfield();
});

// A sweep over MathLive's own list, so that a binding a MathLive upgrade adds
// is run too. That a key reaches its binding is tested in the E2E suite.
test("no key binding left by grammarKeybindings writes text outside the grammar, or switches to text mode", () => {
  // Each start, with the atom the caret follows (none: the field's start).
  const starts = [
    { latex: "", after: "" },
    { latex: "x", after: "x" },
    {
      latex: String.raw`\begin{cases}a&b\\c&\text{otherwise}\end{cases}`,
      after: "a",
    },
  ];
  // Left out: commands that reach outside the field (the clipboard, speech, a
  // menu, a keyboard), and the caret's moves up and down, which measure the
  // drawn field and throw in jsdom.
  const LEFT_OUT = /Clipboard|^speak|^toggle|^(move|extendSelection)(Up|Down)/;
  const bindings = grammarKeybindings(field.keybindings).filter(
    ({ command }) => !LEFT_OUT.test(`${command}`),
  );
  const written: string[] = [];
  const outside: string[] = [];
  const startsText: string[] = [];
  bindings.forEach(({ key, command }) => {
    starts.forEach(({ latex, after }) => {
      field.setValue(latex);
      const offsets = Array.from({ length: field.lastOffset + 1 }, (_, i) => i);
      field.position =
        offsets.find((o) => field.getElementInfo(o)?.latex === after) ?? 0;
      // An earlier command may have switched it.
      Object.assign(field, { mode: "math" });
      field.executeCommand(command as Selector);
      // In a field that holds a \text{} the caret can move into it.
      if (field.mode === "text" && !latex.includes("\\text")) {
        startsText.push(`${key} (${command})`);
      }
      const value = field.getValue();
      written.push(value);
      if (!checkGrammar(value).ok) {
        outside.push(`${key} (${command}) after "${latex}" gives ${value}`);
      }
    });
  });
  // alt+p, so the commands above did run.
  expect(written).toContain(String.raw`x\pi`);
  expect(outside).toEqual([]);
  expect(startsText).toEqual([]);
});
