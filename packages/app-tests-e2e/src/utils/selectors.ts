import type { Page, Locator } from "@playwright/test";
import type { Mathfield } from "mathlive";
import invariant from "tiny-invariant";

type GetItemFormOpts = {
  description?: string;
  id?: string;
};
const getItemForm = (
  page: Page,
  { description, id }: GetItemFormOpts,
): Locator => {
  invariant(description || id, "Either description or id must be provided");
  if (id) {
    return page.getByTestId(`settings-${id}`);
  }
  return page.locator(`css=form[aria-label="Settings for ${description}"]`);
};

/**
 * Get the LaTeX value of a <math-field />. Useful with Playwright locators:
 *
 * @example
 * ```ts
 * await mfLocator.evaluate(getLatex)
 * ```
 */
const getLatex = (e: HTMLElement | SVGElement) => {
  if (e.tagName !== "MATH-FIELD") {
    throw new Error(`Element is a ${e.tagName}, not a MATH_FIELD.`);
  }
  const mf = e as HTMLElement & Mathfield;
  return mf.getValue();
};

/**
 * `getByLabel`, minus MathLive's keyboard sink: a textbox inside each
 * <math-field /> that repeats the field's label.
 */
const getByFieldLabel = (
  root: Page | Locator,
  label: string,
  options?: { exact?: boolean },
): Locator =>
  root
    .getByLabel(label, options)
    .and(root.locator(':not([part="keyboard-sink"])'));

export { getItemForm, getByFieldLabel, getLatex };
