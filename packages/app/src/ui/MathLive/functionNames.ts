import type { MathfieldElement } from "mathlive";
import { depthAt, enclosing, latexAt, select, setCaret } from "./atoms";
import { replaceEdit } from "./replaceEdit";

/*
 * A function MathLive has no command for is `\operatorname{abs}`, and MathLive
 * (0.111) lets the caret into its letters, where an edit writes the name in
 * pieces that the stored-math grammar refuses. This module keeps the caret
 * out, so that a name is stepped over, selected and deleted whole, as `\sin`
 * is.
 *
 * It reads the caret's surroundings from the field's atoms (atoms.ts). Beside
 * the ordering noted there, it relies on one more thing MathLive doesn't
 * document: a name's letters come before its scripts' atoms, each script
 * starting with an atom whose LaTeX is empty. The E2E tests in
 * mathfield-grammar.test.ts ("A function's name is one unit") catch a change.
 */

const NAME = /^\\operatorname\{/;

type Name = {
  /** The caret position just before the name. */
  before: number;
  /** The position after its last letter. */
  lettersEnd: number;
  /** The name's own offset: the position after it and its scripts. */
  after: number;
};

/** The innermost name with `offset` in its letters or in a script, or null. */
const nameHolding = (mf: MathfieldElement, offset: number): Name | null => {
  const after = enclosing(mf, offset).find((holder) =>
    NAME.test(latexAt(mf, holder)),
  );
  if (after === undefined) return null;
  const depth = depthAt(mf, after);
  let before = after - 1;
  while (depthAt(mf, before) > depth) before -= 1;
  let lettersEnd = before + 1;
  while (lettersEnd + 1 < after && latexAt(mf, lettersEnd + 1) !== "") {
    lettersEnd += 1;
  }
  return { before, lettersEnd, after };
};

const inScripts = (name: Name, offset: number) =>
  offset > name.lettersEnd && offset < name.after;

/**
 * Keeps the caret, and both ends of a selection, out of the letters of each
 * function name in `mf`. Returns a function that stops it.
 */
const keepCaretOutOfNames = (mf: MathfieldElement): (() => void) => {
  // Whether a press on the field is placing the caret, and where the caret
  // was when the last press or key began.
  let byPointer = false;
  let from = 0;

  const onSelectionChange = () => {
    const [low, high] = mf.selection.ranges[0];
    if (low === high) {
      const name = nameHolding(mf, low);
      if (!name || low > name.lettersEnd) return;
      // With a script, the position after the letters is the script's start.
      const afterLetters = Math.min(name.lettersEnd + 1, name.after);
      // A click lands on the nearer side; a key crosses the name.
      const forward = byPointer
        ? low - name.before > afterLetters - low
        : low > from;
      setCaret(mf, forward ? afterLetters : name.before);
      return;
    }
    // `position` is the end that moves.
    let [anchor, focus] = mf.position === low ? [high, low] : [low, high];
    // The innermost name an end is in, unless both ends are in its scripts.
    const nameToLeave = (end: number) => {
      const name = nameHolding(mf, end);
      const together =
        name && inScripts(name, anchor) && inScripts(name, focus);
      return together ? null : name;
    };
    // The moving end steps over its name; a drag takes the name in.
    const forward = byPointer ? focus > anchor : focus > from;
    for (let name = nameToLeave(focus); name; name = nameToLeave(focus)) {
      focus = forward ? name.after : name.before;
    }
    for (let name = nameToLeave(anchor); name; name = nameToLeave(anchor)) {
      anchor = focus > anchor ? name.before : name.after;
    }
    if (Math.min(anchor, focus) === low && Math.max(anchor, focus) === high) {
      return;
    }
    select(mf, anchor, focus);
  };

  // MathLive's word deletion steps into the name beside the caret, and the
  // caret rule then moves it across with nothing deleted.
  const onBeforeInput = (event: InputEvent) => {
    const backward = event.inputType === "deleteWordBackward";
    if (!backward && event.inputType !== "deleteWordForward") return;
    const { position } = mf;
    const besideName = backward
      ? NAME.test(latexAt(mf, position))
      : nameHolding(mf, position + 1)?.before === position;
    if (!besideName) return;
    replaceEdit(event, () =>
      mf.executeCommand(backward ? "deleteBackward" : "deleteForward"),
    );
  };

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  // On the document: a virtual keyboard key is pressed outside the field, and
  // sends the field no keydown.
  document.addEventListener(
    "pointerdown",
    (event) => {
      byPointer = event.target === mf;
      from = mf.position;
    },
    options,
  );
  mf.addEventListener(
    "keydown",
    () => {
      byPointer = false;
      from = mf.position;
    },
    options,
  );
  mf.addEventListener("selection-change", onSelectionChange, options);
  mf.addEventListener("beforeinput", onBeforeInput, options);
  return () => controller.abort();
};

export { keepCaretOutOfNames };
