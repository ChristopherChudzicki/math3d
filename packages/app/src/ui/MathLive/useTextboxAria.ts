import type { MathfieldElement } from "mathlive";
import { useEffect } from "react";
import { spoken } from "./spoken";

/** Unique within a field's shadow root, which is all an ID there has to be. */
const NAME_ID = "math3d-name";

/** The elements whose IDs are in `ids`. */
const elementsOf = (ids: string | undefined) =>
  (ids ?? "").split(/\s+/).flatMap((id) => document.getElementById(id) ?? []);

/** The field's label: by reference if it has one, as accessible names are. */
const labelText = (label: string | undefined, labelledBy: string | undefined) =>
  elementsOf(labelledBy)
    .map((el) => el.textContent)
    .join(" ") || label;

const setName = (
  mf: MathfieldElement,
  label: string | undefined,
  latex: string,
) => {
  const root = mf.shadowRoot;
  if (!root) return;
  let name = root.getElementById(NAME_ID);
  if (!name) {
    name = document.createElement("div");
    name.id = NAME_ID;
    name.hidden = true;
    root.append(name);
  }
  // As text: Firefox ignores an `aria-label` on a hidden element.
  name.textContent = [label, spoken(latex)].filter(Boolean).join(": ");
};

/**
 * Gives MathLive's textbox, the element that has focus, the field's name, its
 * description and whether it is invalid.
 *
 * MathLive gives the textbox an `aria-label` and rewrites it on focus, with
 * markup in it or without the math. `aria-labelledby` takes precedence.
 */
const describeTextbox = (
  mf: MathfieldElement,
  describedBy: string | undefined,
  invalid: React.AriaAttributes["aria-invalid"],
) => {
  // If MathLive renames the part, the field works but is read with MathLive's
  // own label and without its error. `mathfield-screen-reader.test.ts` fails.
  const textbox = mf.shadowRoot?.querySelector("[part=keyboard-sink]");
  if (!textbox) return;
  textbox.setAttribute("aria-labelledby", NAME_ID);
  // By element: an ID can't refer to one outside the shadow root.
  textbox.ariaDescribedByElements = elementsOf(describedBy);
  textbox.setAttribute("aria-invalid", String(invalid ?? false));
};

interface Options {
  value: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}

/**
 * Lets a screen reader read a field when it gets focus: its label, its math,
 * its description and whether it is invalid. MathLive (0.111.4-math3d.6) labels
 * its textbox without the math after Tab and with speech markup after a click,
 * and gives it no description or invalid state. If MathLive comes to do these
 * itself, this hook can go.
 *
 * The name doesn't change while the field has focus. NVDA's source
 * (`NVDAObjects/__init__.py`) speaks a focused element's name and description
 * each time one changes, which would read the whole formula after each key;
 * callers keep the description still for the same reason. It also reads the
 * group around the focused element with its description, so the description
 * is on the textbox only. Both are from reading NVDA's code, not from
 * listening to it.
 */
const useTextboxAria = (
  mf: MathfieldElement | null,
  {
    value,
    "aria-label": label,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  }: Options,
) => {
  useEffect(() => {
    if (!mf) return undefined;
    const name = (latex: string) =>
      setName(mf, labelText(label, labelledBy), latex);
    if (document.activeElement !== mf) name(value);
    // The field's own value: `value` can be a render behind it.
    const onFocusOut = () => name(mf.getValue());
    // Not the field's "blur", which doesn't fire when focus goes to MathLive's
    // context menu, inside the shadow root. The name is set as focus goes to
    // the menu, so an edit made from the menu reaches it when focus leaves.
    const root = mf.shadowRoot;
    root?.addEventListener("focusout", onFocusOut);
    return () => root?.removeEventListener("focusout", onFocusOut);
  }, [mf, value, label, labelledBy]);

  useEffect(() => {
    if (!mf) return undefined;
    const describe = () => describeTextbox(mf, describedBy, invalid);
    describe();
    // MathLive makes a new textbox when the field is moved in the DOM (e.g., a
    // keyed reorder), then fires "mount".
    mf.addEventListener("mount", describe);
    return () => mf.removeEventListener("mount", describe);
  }, [mf, describedBy, invalid]);
};

export default useTextboxAria;
