import type { MathfieldElement, Selection } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import { nonAsciiChars } from "@math3d/parser";

/*
 * An edit that is not a paste never takes a field out of the stored-math
 * grammar: one that would is undone, value, selection and mode. A field
 * already outside the grammar (pasted or loaded) takes any edit.
 *
 * MathLive (0.111) has no event that fires after every edit and before the
 * next, so the check runs from three places. The field's `input` handler calls
 * `refuses`, but `input` comes from a timer, later than the next key can, and
 * some edits fire none ("^"). So each keydown checks the edit before it.
 * `beforeinput` says what kind an edit is: `input` reports MathLive's own
 * paste as inserted text.
 */

type State = {
  value: string;
  ok: boolean;
  selection: Selection;
  mode: MathfieldElement["mode"];
};

type Refusal = {
  /** The character, when the refused edit was one inserted character. */
  character: string | null;
};

type GrammarVeto = {
  /**
   * Checks the field after an edit. True when the edit took the field out of
   * the grammar and has been undone, so there is nothing to report.
   */
  refuses: () => boolean;
  /** Takes the field as it is: a value the app set, or its own paste. */
  settle: () => void;
  stop: () => void;
};

/**
 * The field's value with characters outside ASCII written as commands
 * (γ → \gamma).
 */
const asCommands = (mf: MathfieldElement): string => {
  const value = mf.getValue();
  return nonAsciiChars(value).length ? mf.getValue("latex-unstyled") : value;
};

/**
 * Keeps edits of `mf` inside the stored-math grammar. `onRefusal` hears of
 * each edit undone, except a redo.
 */
const keepInGrammar = (
  mf: MathfieldElement,
  onRefusal?: (refusal: Refusal) => void,
): GrammarVeto => {
  const read = (): State => ({
    value: mf.getValue(),
    ok: checkGrammar(asCommands(mf)).ok,
    selection: mf.selection,
    mode: mf.mode,
  });
  let settled = read();
  // The edits begun since `settled` was read.
  let begun: { kind: string; data: string | null }[] = [];
  // The last value refused, while MathLive may still hold it as a redo step.
  let refusedValue: string | null = null;

  const settle = () => {
    settled = read();
    begun = [];
  };

  const restore = (state: State) => {
    // `undo` first: it drops the edit from the history, and MathLive's buffer
    // of typed shortcut letters with it. Only once: with the caret at the
    // start of a `\text{}` each undo adds a step, so a loop never ends.
    mf.executeCommand("undo");
    // MathLive merges some edits into the undo step before them. `setValue`
    // would drop that step when nothing is left to undo, but `insert` does
    // nothing with an empty text.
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
    // With a selection, a change of mode would convert what is selected.
    if (mf.selectionIsCollapsed) Object.assign(mf, { mode: state.mode });
    settled = state;
    begun = [];
  };

  const refuses = (): boolean => {
    const before = settled;
    const edits = begun;
    settle();
    const { value, ok } = settled;
    const isKind = (kind: string) => edits.some((edit) => edit.kind === kind);
    const undone = isKind("historyUndo");
    const redone = isKind("historyRedo");
    // A new edit drops MathLive's redo steps.
    if (value !== before.value && !undone && !redone) refusedValue = null;
    if (ok || !before.ok || isKind("insertFromPaste")) return false;
    // Undo and redo may reach a pasted value outside the grammar.
    if (undone || (redone && value !== refusedValue)) return false;

    refusedValue = value;
    restore(before);
    if (redone) return true;
    const last = edits.at(-1);
    const typed = last?.kind === "insertText" ? last.data ?? "" : "";
    onRefusal?.({ character: Array.from(typed).length === 1 ? typed : null });
    return true;
  };

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  mf.addEventListener("keydown", () => refuses(), options);
  mf.addEventListener(
    "beforeinput",
    ({ inputType, data }) => {
      // An edit with no keydown (a virtual key's): take the caret here.
      if (mf.getValue() === settled.value) {
        settled = { ...settled, selection: mf.selection, mode: mf.mode };
      }
      begun.push({ kind: inputType, data });
    },
    options,
  );
  return {
    refuses,
    settle: () => {
      refusedValue = null;
      settle();
    },
    stop: () => controller.abort(),
  };
};

export { asCommands, keepInGrammar };
export type { GrammarVeto, Refusal };
