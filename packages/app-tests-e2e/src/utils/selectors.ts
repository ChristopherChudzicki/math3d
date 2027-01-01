import type { Page, Locator } from "@playwright/test";
import type { Mathfield } from "@math3d/math-live";
import invariant from "tiny-invariant";

type GetItemFormOpts = {
  description?: string;
  id?: string;
};
const getItemForm = (
  page: Page,
  { description, id }: GetItemFormOpts,
): Locator => {
  if (id) {
    return page.getByTestId(`settings-${id}`);
  }
  invariant(description, "Either description or id must be provided");
  return page.locator("form", {
    has: page
      .getByLabel("Description", { exact: true })
      .and(page.getByText(description, { exact: true })),
  });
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
