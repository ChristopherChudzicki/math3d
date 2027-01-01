import type { MathfieldElement } from "@math3d/math-live";
import { writeScripts } from "./scriptChars";

/**
 * `character` in the grammar's spelling, which has no `*`. A "×" is not made a
 * `\cdot`: `[1,2,3]×[4,5,6]` would be 32, the dot product.
 */
const respelled = (character: string): string =>
  character === "*" ? "\\cdot" : writeScripts(character);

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
  const onBeforeInput = (event: InputEvent) => {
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
    // Silent, so that the notice of a refused "²" names it, not `^{2}`.
    mf.insert(latex, { format: "latex", silenceNotifications: true });
    const init = { inputType: "insertText", bubbles: true, composed: true };
    setTimeout(() => mf.dispatchEvent(new InputEvent("input", init)));
  };
  mf.addEventListener("beforeinput", onBeforeInput);
  return () => mf.removeEventListener("beforeinput", onBeforeInput);
};

export { respellInserted };
