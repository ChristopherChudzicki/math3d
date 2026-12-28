import type { MathfieldElement } from "mathlive";
import { useEffect } from "react";
import { spoken } from "./spoken";

/** Unique within a field's shadow root, which is all an ID there has to be. */
const NAME_ID = "math3d-name";

/**
 * The elements whose IDs are in `ids`. Not read from the field's
 * `ariaLabelledByElements`: once a page has read it, Firefox crashes when a
 * script outside the page, such as Playwright's, reads it too.
 */
const elementsOf = (ids: string | null | undefined) =>
  (ids ?? "").split(/\s+/).flatMap((id) => document.getElementById(id) ?? []);

/** What the app gives a field as its label, by reference or as text. */
const labelOf = (mf: MathfieldElement) =>
  elementsOf(mf.getAttribute("aria-labelledby"))
    .map((el) => el.textContent)
    .join(" ") || mf.getAttribute("aria-label");

const setName = (mf: MathfieldElement, latex: string) => {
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
  name.textContent = [labelOf(mf), spoken(latex)].filter(Boolean).join(": ");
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
  // A MathLive that renames the part only loses this. The E2E tests notice.
  const textbox = mf.shadowRoot?.querySelector("[part=keyboard-sink]");
  if (!textbox) return;
  textbox.setAttribute("aria-labelledby", NAME_ID);
  // By element: an ID can't refer to one outside the shadow root.
  textbox.ariaDescribedByElements = elementsOf(describedBy);
  textbox.ariaInvalid = String(invalid ?? false);
};

interface Options {
  value: string;
  /** A read-only field keeps MathLive's name. */
  readOnly: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}

/**
 * Lets a screen reader read a field when it gets focus: its label, its math,
 * its description and whether it is invalid.
 *
 * The name doesn't change while the field has focus. By its source, NVDA speaks
 * the focused element's name each time it changes: it would read the whole
 * formula after each key.
 */
const useTextboxAria = (
  mf: MathfieldElement | null,
  {
    value,
    readOnly,
    "aria-label": label,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  }: Options,
) => {
  useEffect(() => {
    if (!mf || readOnly) return undefined;
    const update = () => setName(mf, value);
    if (document.activeElement !== mf) update();
    mf.addEventListener("blur", update);
    return () => mf.removeEventListener("blur", update);
  }, [mf, readOnly, value, label, labelledBy]);

  useEffect(() => {
    if (!mf || readOnly) return undefined;
    const describe = () => describeTextbox(mf, describedBy, invalid);
    describe();
    // MathLive makes a new textbox when the field is moved in the DOM (e.g., a
    // keyed reorder), then fires "mount".
    mf.addEventListener("mount", describe);
    return () => mf.removeEventListener("mount", describe);
  }, [mf, readOnly, describedBy, invalid]);
};

export default useTextboxAria;
