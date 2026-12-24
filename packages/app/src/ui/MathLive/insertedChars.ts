import type { MathfieldElement } from "mathlive";
import { writeScripts } from "./scriptChars";

/**
 * `character` in the grammar's spelling, which has no `*`. A "×" is not made a
 * `\cdot`: `[1,2,3]×[4,5,6]` would be 32, the dot product.
 */
const respelled = (character: string): string =>
  character === "*" ? "\\cdot" : writeScripts(character);

/** What `text` is made of, if `writeScripts` makes it one script. */
const asOneScript = (text: string) =>
  /^(?<sign>[\^_])\{(?<body>[^{}]*)\}$/.exec(writeScripts(text))?.groups;

const SILENT = { format: "latex", silenceNotifications: true } as const;

/**
 * Writes some characters inserted into math in `mf`, by a key or without one,
 * in the grammar's spelling, and drops a space. Returns a function that stops
 * it.
 *
 * It inserts during `beforeinput`: a microtask later, an input method's "x*y"
 * would come out as `xy\cdot`. MathLive fires no `input` for that, so this
 * does, without which the app would keep the value from before the character.
 */
const respellInserted = (mf: MathfieldElement): (() => void) => {
  // The script characters just before this one in the same insert, which
  // MathLive announces a character at a time, in one task. A limit: it announces
  // no space, so "x² ³" is `x^{23}`.
  let run = "";

  const onBeforeInput = (event: InputEvent) => {
    const before = run;
    run = "";
    const character = event.data ?? "";
    if (event.inputType !== "insertText" || mf.mode === "text") return;
    if (character === " ") {
      // MathLive would add a space to a `\text{}` one atom away, or write one
      // that can't be seen: `\text{otherwise}y\text{ }`.
      event.preventDefault();
      return;
    }
    const latex = respelled(character);
    if (latex === character) return;
    event.preventDefault();
    const script = before ? asOneScript(before + character) : undefined;
    if (script) {
      // The command selects the script. Inserted apart, "x¹²" would be
      // `x^1^2`, which the grammar refuses.
      mf.executeCommand(
        script.sign === "^" ? "moveToSuperscript" : "moveToSubscript",
      );
      mf.insert(script.body, SILENT);
      mf.executeCommand("moveAfterParent");
    } else {
      // Silent, so that the notice of a refused "²" names it, not `^{2}`.
      mf.insert(latex, SILENT);
    }
    if (asOneScript(character)) {
      run = script ? before + character : character;
      queueMicrotask(() => {
        run = "";
      });
    }
    const init = { inputType: "insertText", bubbles: true, composed: true };
    setTimeout(() => mf.dispatchEvent(new InputEvent("input", init)));
  };
  mf.addEventListener("beforeinput", onBeforeInput);
  return () => mf.removeEventListener("beforeinput", onBeforeInput);
};

export { respellInserted };
