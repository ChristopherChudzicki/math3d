import { createRequire } from "node:module";
import type { MathfieldElement } from "mathlive";

/**
 * Mounts a MathLive field in jsdom. The function returned gives what MathLive
 * writes back for a text when the whole field is its own.
 */
const mountRewriter = async (): Promise<(text: string) => string> => {
  // What a field needs to mount and jsdom lacks.
  const nothing = () => {};
  globalThis.ResizeObserver = class {
    observe = nothing;

    unobserve = nothing;

    disconnect = nothing;
  };
  window.matchMedia = () =>
    ({ matches: false, addEventListener() {} }) as unknown as MediaQueryList;
  Object.defineProperty(document, "fonts", {
    value: { ready: new Promise(() => {}) },
  });
  // `require`, not `import`: Node gives an import MathLive's `node` entry,
  // which has no `MathfieldElement`.
  const { MathfieldElement: Field } = createRequire(import.meta.url)(
    "mathlive",
  ) as typeof import("mathlive");
  Field.fontsDirectory = null;
  Field.soundsDirectory = null;
  const field: MathfieldElement = new Field();
  document.body.append(field);
  return (text) => {
    field.setValue(text);
    return field.getValue("latex-unstyled");
  };
};

export default mountRewriter;
