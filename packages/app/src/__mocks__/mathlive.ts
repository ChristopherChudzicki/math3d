/**
 * Shows its LaTeX as text, where MathLive would typeset it, and is named with
 * it, where MathLive would name it with its spoken form.
 */
class MathSpan extends HTMLElement {
  render() {
    this.setAttribute("role", "img");
    this.setAttribute("aria-label", this.textContent ?? "");
  }
}
customElements.define("math-span", MathSpan);

/** Holds the static options `ui/MathLive/mathlive.ts` sets. */
export const MathfieldElement = {};

// @ts-expect-error - not fully mocked
window.mathVirtualKeyboard = {
  // `ui/MathLive/keyboards.ts` builds its Greek page from MathLive's.
  normalizedLayouts: [{ layers: [] }],
};
