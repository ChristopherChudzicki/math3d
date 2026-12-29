import "./mathlive";

import type { MathfieldElement } from "mathlive";
import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";

import composeRefs from "@/util/composeRefs";
import { stepOutForClosers } from "./closers";
import { countGrammarBreach } from "./countGrammarBreach";
import { keepCaretOutOfNames } from "./functionNames";
import { asCommands, keepInGrammar } from "./grammarVeto";
import type { GrammarVeto } from "./grammarVeto";
import { respellInserted } from "./insertedChars";
import { grammarKeybindings } from "./keybindings";
import { rewritePastes } from "./pastedText";
import { refusalNotices } from "./refusalNotices";
import type { MathFieldWebComponentProps } from "./types";
import useTextboxAria from "./useTextboxAria";

type MathfieldPropsOptions = Pick<
  MathfieldElement,
  "inlineShortcuts" | "readOnly" | "menuItems" | "placeholder"
>;
interface MathfieldProps extends MathFieldWebComponentProps {
  value?: string;
  options?: Partial<MathfieldPropsOptions>;
}

type OnMathFieldChange = NonNullable<MathfieldProps["onChange"]>;

/**
 * MathLive's LaTeX command mode takes any command, most of which the parser
 * rejects, so the field cancels every switch into it. `mode-change` fires
 * before the switch, with `mode` already the new one.
 */
const vetoLatexMode = (event: Event) => {
  const mf = event.target as MathfieldElement;
  if (mf.mode === "latex") event.preventDefault();
};

let textSizeSheet: CSSStyleSheet | undefined;

/**
 * Sets `\text{}` in the app's text size. Math is 1.25 times that
 * (globals.css), and MathLive offers no hook for text size, only for its font
 * (`--text-font-family`), so this goes into the field's shadow root. MathLive
 * measures the rendered text, so the caret and selection still fit it.
 */
const addTextSizeSheet = (mf: MathfieldElement) => {
  const root = mf.shadowRoot;
  if (!root) return;
  if (!textSizeSheet) {
    textSizeSheet = new CSSStyleSheet();
    textSizeSheet.replaceSync(".ML__text { font-size: 0.8em; }");
  }
  if (root.adoptedStyleSheets.includes(textSizeSheet)) return;
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, textSizeSheet];
};

/**
 * A React component for MathLive's MathField.
 *
 * Note: Following React's convention, `props.onChange` is bound to the `input`
 * event. See https://reactjs.org/docs/dom-elements.html#onchange
 */
const MathField = (props: MathfieldProps) => {
  const {
    onKeyDown,
    onChange,
    className,
    value,
    defaultValue,
    options,
    ref,
    // Only for MathLive's textbox: on the group around it too, NVDA would read
    // an error twice (see `useTextboxAria`).
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ...others
  } = props;
  const [mf, setMf] = useState<MathfieldElement | null>(null);
  const appliedRef = useRef<Partial<MathfieldPropsOptions>>({});
  const [reports, countReport] = useReducer((n: number) => n + 1, 0);
  const vetoRef = useRef<GrammarVeto | null>(null);

  useEffect(() => {
    if (!mf) return undefined;
    addTextSizeSheet(mf);
    mf.addEventListener("mode-change", vetoLatexMode);
    return () => mf.removeEventListener("mode-change", vetoLatexMode);
  }, [mf]);

  useEffect(() => {
    if (!mf) return undefined;
    // MathLive restores its default bindings when the element is moved in the
    // DOM, then fires "mount". Out of the DOM, `keybindings` throws.
    const removeBindings = () => {
      if (mf.isConnected) mf.keybindings = grammarKeybindings(mf.keybindings);
    };
    removeBindings();
    mf.addEventListener("mount", removeBindings);
    return () => mf.removeEventListener("mount", removeBindings);
  }, [mf]);

  useEffect(() => {
    if (!mf) return undefined;
    const notices = refusalNotices(mf);
    // Before the other key handlers, so that its keydown check runs first.
    const veto = keepInGrammar(mf, notices.show, countGrammarBreach);
    vetoRef.current = veto;
    const stops = [
      veto.stop,
      respellInserted(mf),
      stepOutForClosers(mf),
      rewritePastes(mf),
      keepCaretOutOfNames(mf),
      notices.stop,
    ];
    return () => stops.forEach((stop) => stop());
  }, [mf]);

  useEffect(() => {
    if (!mf || !options) return undefined;
    const apply = () => {
      const applied = appliedRef.current;
      (Object.keys(options) as (keyof MathfieldPropsOptions)[]).forEach(
        (key) => {
          if (options[key] === applied[key]) return;
          // @ts-expect-error keys, values not correlated well.
          mf[key] = options[key];
          // @ts-expect-error keys, values not correlated well.
          applied[key] = options[key];
        },
      );
    };
    apply();
    // MathLive resets these options when the element is moved in the DOM
    // (e.g., a keyed reorder), firing "mount" once it has reconnected.
    const reapply = () => {
      appliedRef.current = {};
      apply();
    };
    mf.addEventListener("mount", reapply);
    return () => mf.removeEventListener("mount", reapply);
  }, [mf, options]);

  // Runs when `value` changes, and after each reported edit in case `onChange`
  // refused it. Syncing on every render undoes edits MathLive hasn't reported:
  // it reports each a tick late, and "^" inserts "^{}" with no input event.
  useEffect(() => {
    if (!mf) return;
    const mfValue = mf.getValue();
    if (mfValue !== value) {
      mf.setValue(value);
      /**
       * In an empty mathfield:
       *  1. Typing "[" results in LaTeX "\left\lbrack\right?"
       *  2. But in a controlled field, the cursor is put at end of line rather
       *     than in between the fences.
       * This attempts to account for that issue. *Likely there is a better way
       * to make a controlled field.*
       */
      if (value?.endsWith("?") && !mfValue.endsWith("?")) {
        mf.executeCommand("moveToPreviousWord");
      }
      vetoRef.current?.accept();
    }
  }, [mf, value, reports]);

  useTextboxAria(mf, {
    value: value ?? "",
    "aria-label": others["aria-label"],
    "aria-labelledby": others["aria-labelledby"],
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  });

  const handleInput: OnMathFieldChange = (e) => {
    if (vetoRef.current?.checkEdit()) return;
    const field = e.currentTarget;
    const { inputType } = e.nativeEvent as InputEvent;
    // MathLive keeps text typed or pasted into an empty field as it came:
    // rewrite it as commands (γ → \gamma).
    const commands = asCommands(field);
    if (commands !== field.value) {
      const isUndo = inputType === "historyUndo";
      if (isUndo || inputType === "historyRedo") {
        // The rewrite is its own undo step: step past the state before it.
        // The repeated command fires its own input event. A loaded `a + b` has
        // no step before it, and is reported as it is: unreported, the app
        // would keep the edit just undone.
        if (isUndo ? field.canUndo() : field.canRedo()) {
          field.executeCommand(isUndo ? "undo" : "redo");
          return;
        }
      } else {
        const { position } = field;
        field.setValue(commands);
        // The same symbols, so the same position. A limit: it is too far
        // if a pair of braces before it was dropped (extraBraces.ts).
        field.position = position;
        vetoRef.current?.accept();
      }
    }
    countReport();
    onChange?.(e);
  };

  // A new ref callback each render would detach and reattach the ref,
  // setting `mf` twice per render.
  const composedRef = useMemo(() => composeRefs(ref, setMf), [ref]);
  return (
    <math-field
      {...others}
      class={className}
      onInput={handleInput}
      ref={composedRef}
    />
  );
};

export default MathField;
export type { MathfieldProps, OnMathFieldChange };
