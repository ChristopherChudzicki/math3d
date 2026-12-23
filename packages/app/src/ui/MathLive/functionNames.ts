import type { MathfieldElement } from "mathlive";

/*
 * A function MathLive has no command for is `\operatorname{abs}`, and MathLive
 * (0.111) lets the caret into its letters, where an edit writes the name in
 * pieces that the stored-math grammar refuses. This module keeps the caret
 * out, so that a name is stepped over, selected and deleted whole, as `\sin`
 * is.
 *
 * It reads the caret's surroundings from `getElementInfo` and relies on atom
 * ordering MathLive doesn't document: an atom's offset follows its children's
 * (closers.ts), and a name's letters come before its scripts' atoms, each
 * script starting with an atom whose LaTeX is empty. The E2E tests in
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
  const info = (o: number) => mf.getElementInfo(o) ?? {};
  const depth = (o: number) => info(o).depth ?? 0;
  // The atoms that hold `offset` are the next offsets at each shallower depth.
  let d = depth(offset);
  for (let after = offset + 1; after <= mf.lastOffset && d > 0; after += 1) {
    if (depth(after) < d) {
      d = depth(after);
      if (NAME.test(info(after).latex ?? "")) {
        let before = after - 1;
        while (depth(before) > d) before -= 1;
        let lettersEnd = before + 1;
        while (lettersEnd + 1 < after && info(lettersEnd + 1).latex !== "") {
          lettersEnd += 1;
        }
        return { before, lettersEnd, after };
      }
    }
  }
  return null;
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
      // eslint-disable-next-line no-param-reassign
      mf.position = forward ? afterLetters : name.before;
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
    const ends: [number, number] = [
      Math.min(anchor, focus),
      Math.max(anchor, focus),
    ];
    if (ends[0] === low && ends[1] === high) return;
    // eslint-disable-next-line no-param-reassign
    mf.selection = {
      ranges: [ends],
      direction: focus < anchor ? "backward" : "forward",
    };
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
  return () => controller.abort();
};

/*
 * MathLive (0.111) writes a function's name in pieces once a key edits it: a
 * "y" typed into `\operatorname{abs}` gives
 * `\operatorname{\mathrm{ab}\mathrm{y}\mathrm{s}}`, or `\mathrm{abs}y` at the
 * name's end. The pieces display as one name, and the stored-math grammar
 * takes a name as one word.
 */

const PIECE = /\\mathrm\{([a-zA-Z0-9]+)\}/g;
const NAME_IN_PIECES =
  /\\operatorname\{((?:\\mathrm\{[a-zA-Z0-9]+\}|[a-zA-Z0-9])+)\}/g;

/**
 * `latex` with each function name that is split into pieces written as one
 * word. A name that would start with a digit, or that holds anything but
 * letters and digits, is left as it is.
 */
const rejoinFunctionNames = (latex: string): string =>
  latex.replace(NAME_IN_PIECES, (whole, pieces: string) => {
    const name = pieces.replace(PIECE, "$1");
    const isOnePiece = pieces === name || pieces === `\\mathrm{${name}}`;
    return isOnePiece || /^\d/.test(name) ? whole : `\\operatorname{${name}}`;
  });

export { keepCaretOutOfNames, rejoinFunctionNames };
