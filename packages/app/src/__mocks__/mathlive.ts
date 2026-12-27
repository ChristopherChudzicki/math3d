export const renderMathInElement = vi.fn();

export const convertLatexToMarkup = vi.fn(
  (latex: string) => `<span class="ML__latex">${latex}</span>`,
);

export const convertLatexToSpeakableText = vi.fn((latex: string) => latex);

/** Holds the static options `ui/MathLive/mathlive.ts` sets. */
export const MathfieldElement = {};

// @ts-expect-error - not fully mocked
window.mathVirtualKeyboard = {
  // `ui/MathLive/keyboards.ts` builds its Greek page from MathLive's.
  normalizedLayouts: [{ layers: [] }],
};
