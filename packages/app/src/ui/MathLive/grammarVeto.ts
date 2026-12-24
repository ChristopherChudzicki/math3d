import type { MathfieldElement, Selection } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import type { GrammarCheck } from "@math3d/math-grammar";
import { replaceExtraBraces } from "./extraBraces";
import { depthAt, latexAt, select, TEXT_SPACE } from "./atoms";

/*
 * Typing never takes a field out of the stored-math grammar: an edit that
 * would is undone, or, for a deletion, widened. MathLive alone lets a deleted
 * "y" turn `x^2y^3` into `x^2^3`. Three exceptions:
 *
 * - A paste stays: undone, a pasted `2é+1` would vanish instead of being
 *   there to correct.
 * - A field already outside takes any edit: undoing would refuse even the
 *   Backspaces that correct a loaded `2*t`.
 * - Undo and redo may go back to a value the field was left with outside.
 *
 * MathLive (0.111) fires `input` from a timer. So the check runs on `input`;
 * at each keydown, or on a busy page the late undo would take the keys typed
 * since with it; and when the field loses focus, or the late undo would open
 * its notice beside a field just left. `beforeinput` records the kind of
 * edit, since `input` reports MathLive's own paste into math as inserted text.
 * A check on `beforeinput` alone would miss `\left(x^2^3\right)`: MathLive sends
 * none for a closing fence, a shortcut's conversion or an added empty script.
 */

type State = {
  value: string;
  /** The value as it was checked (`asCommands`). */
  checked: string;
  ok: boolean;
  selection: Selection;
};

type Refusal = {
  /** The character, when all that was refused is one inserted character. */
  character: string | null;
};

type GrammarFailure = Extract<GrammarCheck, { ok: false }>;

/** An edit that was refused, or a paste that was kept outside the grammar. */
type GrammarBreach = Refusal & {
  /** A `paste` is always one that was kept, and the others were refused. */
  edit: "insert" | "delete" | "cut" | "paste";
  /** The field's whole text with the edit made. */
  text: string;
  /** `prime` is one the grammar takes and the field doesn't (`isAllowed`). */
  reason: GrammarFailure["reason"] | "prime";
  /** Where in `text` it fails. */
  offset: number;
};

type GrammarVeto = {
  /**
   * Checks the field after an edit, and undoes or widens one that took it out
   * of the grammar. True when there is no edit to report to the app.
   */
  checkEdit: () => boolean;
  /** Accepts the field as it is, after the app set its value. */
  accept: () => void;
  stop: () => void;
};

/**
 * The field's value, or MathLive's own spelling of it if only that is in the
 * grammar: text put into an empty field stays as it came (`γ`, `a + b`) until
 * the next edit. The spelling is without extra braces, since the field doesn't
 * show the ones left by a paste such as `\sin{x}×2` once its "×" is deleted. If
 * neither is, the value as it is: rewriting it at each edit would add undo steps.
 */
const asCommands = (mf: MathfieldElement): string => {
  const value = mf.getValue();
  if (checkGrammar(value).ok) return value;
  const respelled = replaceExtraBraces(mf.getValue("latex-unstyled"));
  return checkGrammar(respelled).ok ? respelled : value;
};

const PRIME = /\\(double)?prime/;

/**
 * Whether the field holds what may be typed. The grammar takes the prime that
 * a "'" writes, `x^{\prime}`, but the parser reads none.
 */
const isAllowed = (latex: string) =>
  checkGrammar(latex).ok && !PRIME.test(latex);

/** Why `isAllowed` refuses `text`. Only for text it does refuse. */
const failureOf = (text: string): Pick<GrammarBreach, "reason" | "offset"> => {
  const check = checkGrammar(text);
  return check.ok
    ? { reason: "prime", offset: text.search(PRIME) }
    : { reason: check.reason, offset: check.offset };
};

/**
 * The kind of a refused edit, from its last `beforeinput`. MathLive sends none
 * for a closing fence, which counts as an insert.
 */
const editOf = (inputType = ""): GrammarBreach["edit"] => {
  if (inputType === "deleteByCut") return "cut";
  return inputType.startsWith("delete") ? "delete" : "insert";
};

/**
 * The end of the script on the atom that ends at `offset`, or null. `offset`
 * may be the script's own first atom, which has no LaTeX (functionNames.ts).
 */
const scriptEnd = (mf: MathfieldElement, offset: number): number | null => {
  const base = latexAt(mf, offset) === "" ? offset - 1 : offset;
  const depth = depthAt(mf, base);
  let end = base + 1;
  while (end <= mf.lastOffset && depthAt(mf, end) > depth) end += 1;
  return /^[\^_]/.test(latexAt(mf, end)) ? end : null;
};

/**
 * The most steps one undo or redo takes past values the field never held. With
 * the caret at the start of a `\text{}` each undo adds a step, so without a
 * bound it may never end.
 */
const MAX_STEPS = 50;

/**
 * Keeps edits of `mf` inside the grammar. `onRefusal` hears of each one undone,
 * except an undo, a redo, and one undone as the field loses focus. `onBreach`
 * hears of the same edits, of one undone as the field loses focus, and of each
 * paste that leaves the field outside.
 */
const keepInGrammar = (
  mf: MathfieldElement,
  onRefusal: (refusal: Refusal) => void,
  onBreach: (breach: GrammarBreach) => void,
): GrammarVeto => {
  const read = (): State => {
    const checked = asCommands(mf);
    return {
      value: mf.getValue(),
      checked,
      ok: isAllowed(checked),
      selection: mf.selection,
    };
  };
  let settled = read();
  // The edits `beforeinput` announced since `settled` was read.
  let announced: { kind: string; data: string | null }[] = [];
  let isComposing = false;
  // Whether the edit to come is that of a key just pressed.
  let isKeyDown = false;
  // Whether a `beforeinput` now is of the same insert as the one before it.
  let isInserting = false;
  // The values outside the grammar that the field has been left with, where
  // undo and redo may stop. Without it, undoing a "y" typed over a pasted
  // "2é+1" would step past the paste to the empty field.
  const held = new Set(settled.ok ? [] : [settled.value]);

  const settle = () => {
    settled = read();
    announced = [];
  };

  const accept = () => {
    settle();
    if (!settled.ok) held.add(settled.value);
  };

  const restore = (state: State) => {
    // `undo` first, to take the edit's own step back: a refused key held down
    // would else leave more steps than `stepPast` crosses, and undo would do
    // nothing.
    mf.executeCommand("undo");
    // MathLive merges some edits into the undo step before them, so one undo
    // can go too far: "x" then a refused "é" goes back to the empty field.
    // `insert` keeps that step, where `setValue` drops it if nothing is left
    // to undo; but `insert` ignores "" at a bare caret.
    const undone = mf.getValue() === state.value;
    if (!undone && state.value === "") mf.setValue("");
    else if (!undone) {
      mf.insert(state.value, {
        insertionMode: "replaceAll",
        format: "latex",
        mode: "math",
        silenceNotifications: true,
      });
    }
    Object.assign(mf, { selection: state.selection });
    settled = state;
    announced = [];
  };

  /**
   * Repeats an undo or redo that left the field outside the grammar, on a value
   * it never held, until it reaches one it can stay on. MathLive's history has
   * such values: each part of an insert, and refused edits. A step back to
   * `before`'s value would look like an undo that did nothing.
   */
  const stepPast = (before: State, command: "undo" | "redo") => {
    const canStep = () => (command === "undo" ? mf.canUndo() : mf.canRedo());
    const canStay = () =>
      settled.value !== before.value && (settled.ok || held.has(settled.value));
    for (let n = 0; n < MAX_STEPS && !canStay() && canStep(); n += 1) {
      mf.executeCommand(command);
      settle();
    }
    if (!canStay()) restore(before);
  };

  /**
   * Repeats a refused deletion with what follows it: a script (x^2y^3 without
   * its "y" is x^2^3) or a second space in a `\text{}`. False, with the field
   * as `before`, if that is refused too.
   */
  const widenDeletion = (
    before: State,
    kind: string,
    edited: { position: number; lastOffset: number },
  ) => {
    const [low, high] = before.selection.ranges[0];
    const isForward = low === high && kind.endsWith("Forward");
    const last = isForward ? high + mf.lastOffset - edited.lastOffset : high;
    // The deletion only unwrapped something, such as a root sign.
    if (depthAt(mf, last) !== depthAt(mf, high)) return false;
    const end =
      latexAt(mf, last + 1) === TEXT_SPACE ? last + 1 : scriptEnd(mf, last);
    if (end === null) return false;
    select(mf, edited.position, end);
    mf.executeCommand("deleteBackward");
    settle();
    if (settled.ok) return true;
    restore(before);
    return false;
  };

  const checkEdit = (report = onRefusal): boolean => {
    // A limit: what an input method reports while composing is not checked.
    // MathLive deletes a selection as composing starts, so undoing that would
    // put it back beside the composed text: "a" composed over the "y" of
    // `x^2y^3` would give `x^2y^3a`.
    // A composition cancelled over a selection can also leave the value last
    // reported to the app behind the field's, until the next edit.
    if (isComposing) return false;
    const before = settled;
    const edits = announced;
    settle();
    const { value, checked, ok } = settled;
    const isKind = (kind: string) => edits.some((edit) => edit.kind === kind);
    const isHistory = isKind("historyUndo") || isKind("historyRedo");
    const isPaste = isKind("insertFromPaste");
    if (ok || !before.ok || isPaste || (isHistory && held.has(value))) {
      if (!ok) held.add(value);
      // MathLive announces a paste even of an image, which inserts nothing.
      if (!ok && isPaste && value !== before.value) {
        onBreach({
          edit: "paste",
          character: null,
          text: checked,
          ...failureOf(checked),
        });
      }
      return false;
    }
    if (isHistory) {
      // Each step fires an `input` of its own, which reports where it ended.
      stepPast(before, isKind("historyUndo") ? "undo" : "redo");
      return true;
    }

    const { position, lastOffset } = mf;
    restore(before);
    const last = edits.at(-1);
    // Widened, a cut would take more than it copied: "+y" cut from `x_1+y_2`
    // would leave `x_1`.
    if (
      last?.kind.startsWith("delete") &&
      last.kind !== "deleteByCut" &&
      widenDeletion(before, last.kind, { position, lastOffset })
    )
      return false;
    // With more than one, there is no telling which character was refused: a
    // notice for "éb" would name the "b". MathLive escapes some: "#" comes as
    // "\#".
    const typed =
      edits.length === 1 && last?.kind === "insertText"
        ? (last.data ?? "").replace(/^\\(?=\W$)/, "")
        : "";
    const character = Array.from(typed).length === 1 ? typed : null;
    report({ character });
    onBreach({
      edit: editOf(last?.kind),
      character,
      text: checked,
      ...failureOf(checked),
    });
    return true;
  };

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  mf.addEventListener(
    "keydown",
    () => {
      checkEdit();
      isKeyDown = true;
    },
    options,
  );
  mf.addEventListener(
    "keyup",
    () => {
      isKeyDown = false;
    },
    options,
  );
  // Not capturing: MathLive stops the event, once it reaches its own input, if
  // the field is to keep the focus, as for a press on the virtual keyboard.
  mf.addEventListener("blur", () => checkEdit(() => {}), {
    signal: controller.signal,
  });
  mf.addEventListener(
    "compositionstart",
    () => {
      // MathLive deletes a selection next, as part of the edit to come: else a
      // refused "é" would take the selected `y` of `x+y` with it.
      checkEdit();
      isKeyDown = true;
      isComposing = true;
    },
    options,
  );
  mf.addEventListener(
    "compositionend",
    () => {
      isComposing = false;
    },
    options,
  );
  mf.addEventListener(
    "beforeinput",
    ({ inputType, data, isTrusted }) => {
      // The browser's own event, of text MathLive has yet to read.
      if (isTrusted) return;
      // MathLive sends one for each character of an insert, all in one task,
      // and a refused one undoes the whole insert: else "sin(x)" would leave
      // `sin(x`.
      if (!isInserting) {
        isInserting = true;
        queueMicrotask(() => {
          isInserting = false;
        });
        // An edit with no keydown (from a virtual key): its caret is read here.
        // Else, with the caret moved back in `ab`, a refused "é" would return
        // it to the end, and a "c" typed next would give `abc`.
        const now = read();
        // An earlier edit that MathLive has yet to report, as text put in right
        // after a key, is accepted, or a refused "é" would take the "b" of
        // "abé" with it. But a key's own edit starts at its keydown, where
        // MathLive removes a selected placeholder.
        if (now.value === settled.value || (now.ok && !isKeyDown)) settle();
        isKeyDown = false;
      }
      announced.push({ kind: inputType, data });
    },
    options,
  );
  return {
    checkEdit: () => checkEdit(),
    accept,
    stop: () => controller.abort(),
  };
};

export { asCommands, keepInGrammar };
export type { GrammarBreach, GrammarVeto, Refusal };
