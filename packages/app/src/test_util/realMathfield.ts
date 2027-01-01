import type { MathfieldElement } from "@math3d/math-live";
import { loadRealMathLive } from "./realMathLive";

/**
 * Mounts a field of the real MathLive, which setupTests.ts mocks. Patches the
 * globals jsdom lacks, for the rest of the spec file.
 */
const mountRealMathfield = (): MathfieldElement => {
  const nothing = () => {};
  globalThis.ResizeObserver = class {
    observe = nothing;

    unobserve = nothing;

    disconnect = nothing;
  };
  window.matchMedia = () =>
    ({ matches: false, addEventListener() {} }) as unknown as MediaQueryList;
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: new Promise(() => {}) },
  });
  // A command scrolls to the caret, and plays a sound when it can't move.
  Element.prototype.scroll = nothing;
  globalThis.AudioContext = class {
    state = "running";
  } as unknown as typeof AudioContext;
  const { MathfieldElement: Field } = loadRealMathLive();
  Field.fontsDirectory = null;
  Field.plonkSound = null;
  const field = new Field();
  document.body.append(field);
  return field;
};

export default mountRealMathfield;
