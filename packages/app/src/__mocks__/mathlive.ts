/**
 * Shows its LaTeX as text, where MathLive would typeset it. Unless it has a
 * name already, it is named with its LaTeX, where MathLive would name it with
 * its spoken form.
 */
class MathSpan extends HTMLElement {
  render() {
    this.setAttribute("role", "img");
    if (this.hasAttribute("aria-label")) return;
    this.setAttribute("aria-label", this.textContent ?? "");
  }
}
customElements.define("math-span", MathSpan);

/** Holds the static options `ui/MathLive/mathlive.ts` sets. */
export const MathfieldElement = {};

// @ts-expect-error - not fully mocked
window.mathVirtualKeyboard = Object.assign(new EventTarget(), {
  boundingRect: { height: 0 },
  // `ui/MathLive/keyboards.ts` builds its Greek page from MathLive's.
  normalizedLayouts: [{ layers: [] }],
});
