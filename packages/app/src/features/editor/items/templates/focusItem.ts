import type { MathfieldElement } from "@math3d/math-live";
import { scrollFieldIntoView } from "@/util/scrollFieldIntoView";

/**
 * Focuses an object's main field (the first math field in its form, or a
 * folder's description) and selects its content, so typing replaces it.
 */
const focusMainField = (id: string): void => {
  const form = document.querySelector(`form[data-item-id="${id}"]`);
  const field =
    // By class, since unit tests render a textarea in place of a math-field.
    form?.querySelector<MathfieldElement | HTMLTextAreaElement>(
      ".small-math-field",
    ) ?? form?.querySelector("textarea");
  if (!field) return;
  field.focus();
  if ("executeCommand" in field) {
    // MathLive's `focus` takes 60 ms to reach its textbox, and keys typed
    // before then are lost. Selecting right after it gets there at once;
    // `select` would too, but without drawing the selection.
    field.executeCommand("selectAll");
  } else {
    field.select();
  }
  scrollFieldIntoView(field);
};

/** Focuses the group around an item, which has its name. */
const focusItem = (id: string, options?: FocusOptions): void => {
  document
    .querySelector(`form[data-item-id="${id}"]`)
    ?.closest<HTMLElement>("[role=group]")
    ?.focus(options);
};

export { focusItem, focusMainField };
