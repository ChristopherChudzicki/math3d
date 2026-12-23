import "./mathlive";

import { MathfieldElement } from "mathlive";
import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";

import { nonAsciiChars } from "@math3d/parser";
import composeRefs from "@/util/composeRefs";
import { handleCloserKeydown } from "./closers";
import { keepCaretOutOfNames, rejoinFunctionNames } from "./functionNames";
import { grammarKeybindings } from "./keybindings";
import { handlePaste } from "./pastedText";
import { handleSwallowedKeydown } from "./swallowedKeys";
import type { MathFieldWebComponentProps } from "./types";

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

// Null turns off MathLive's rewrite of a typed "1e3" as "1\times10^{3}",
// which is outside the stored-math grammar.
MathfieldElement.scientificNotationTemplate = null;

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
    ...others
  } = props;
  const [mf, setMf] = useState<MathfieldElement | null>(null);
  const appliedRef = useRef<Partial<MathfieldPropsOptions>>({});
  const [reports, countReport] = useReducer((n: number) => n + 1, 0);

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
    const onKeydown = (event: KeyboardEvent) => {
      handleSwallowedKeydown(mf, event);
      handleCloserKeydown(mf, event);
    };
    const onPaste = (event: ClipboardEvent) => handlePaste(mf, event);
    // Capture, so they run before MathLive's own handling.
    mf.addEventListener("keydown", onKeydown, { capture: true });
    mf.addEventListener("paste", onPaste, { capture: true });
    return () => {
      mf.removeEventListener("keydown", onKeydown, { capture: true });
      mf.removeEventListener("paste", onPaste, { capture: true });
    };
  }, [mf]);

  useEffect(() => (mf ? keepCaretOutOfNames(mf) : undefined), [mf]);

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
    }
  }, [mf, value, reports]);

  const handleInput: OnMathFieldChange = (e) => {
    const field = e.currentTarget;
    const { inputType } = e.nativeEvent as InputEvent;
    // MathLive keeps text typed or pasted into an empty field as it came:
    // rewrite it as commands (γ → \gamma).
    const commands = nonAsciiChars(field.value).length
      ? field.getValue("latex-unstyled")
      : field.value;
    const rewritten = rejoinFunctionNames(commands);
    if (rewritten !== field.value) {
      if (inputType === "historyUndo" || inputType === "historyRedo") {
        // The rewrite is its own undo step: step past the state before it.
        // The repeated command fires its own input event.
        field.executeCommand(inputType === "historyUndo" ? "undo" : "redo");
        return;
      }
      const { position } = field;
      field.setValue(rewritten);
      field.position = position; // the same symbols, so the same position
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
