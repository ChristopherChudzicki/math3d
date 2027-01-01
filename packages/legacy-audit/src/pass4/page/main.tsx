/**
 * Legacy audit, pass 4: one of the app's own math fields, controlled as the
 * editor's MathValue widget controls it, for roundtrip.ts to drive.
 */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { MathfieldElement } from "@math3d/math-live";
import SmallMathField from "@/ui/SmallMathField";
import "./api";

const errorsOf = (mf: MathfieldElement) =>
  mf.errors.map((e) => (e.arg ? `${e.code}:${e.arg}` : e.code));

// Each argument starts with an empty atom below the top level.
const argumentsOf = (mf: MathfieldElement) => {
  const offsets: number[] = [];
  for (let o = 1; o <= mf.lastOffset; o += 1) {
    const info = mf.getElementInfo(o);
    if (info?.depth && info.latex === "") offsets.push(o);
  }
  return offsets;
};

let loaded: { n: number; resolve: () => void } | undefined;
let inputWaiter: { n: number; resolve: (ok: boolean) => void } | undefined;

const Harness = () => {
  const [state, setState] = useState({ latex: "", n: 0 });
  const mf = useRef<MathfieldElement>(null);
  // What the editor would store: the value of the field's last input event.
  const stored = useRef<{ value: string | null; inputs: number }>({
    value: null,
    inputs: 0,
  });

  useEffect(() => {
    // Runs after MathField's own effect has written the value to the field.
    if (loaded?.n === state.n) loaded.resolve();
  }, [state]);
  const n = useRef(0);

  useEffect(() => {
    const mounted = () => {
      if (!mf.current) throw new Error("The math field isn't mounted");
      return mf.current;
    };
    window.pass4 = {
      ready: true,
      load: (latex, caret) =>
        new Promise<void>((resolve) => {
          n.current += 1;
          loaded = { n: n.current, resolve };
          stored.current = { value: null, inputs: 0 };
          setState({ latex, n: n.current });
        }).then(() => {
          const field = mounted();
          field.focus();
          field.position = caret === "end" ? field.lastOffset : caret;
          return { value: field.getValue(), errors: errorsOf(field) };
        }),
      inputs: (want, timeoutMs) =>
        new Promise<boolean>((resolve) => {
          if (stored.current.inputs >= want) {
            resolve(true);
            return;
          }
          inputWaiter = { n: want, resolve };
          // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- the page lives as long as the audit
          setTimeout(() => {
            if (inputWaiter?.resolve !== resolve) return;
            inputWaiter = undefined;
            resolve(false);
          }, timeoutMs);
        }),
      arguments: () => argumentsOf(mounted()),
      read: () => {
        const field = mounted();
        return {
          stored: stored.current.value,
          inputs: stored.current.inputs,
          value: field.getValue(),
          errors: errorsOf(field),
        };
      },
    };
  }, []);

  return (
    <SmallMathField
      ref={mf}
      value={state.latex}
      onChange={(e) => {
        stored.current = {
          value: e.target.value,
          inputs: stored.current.inputs + 1,
        };
        if (inputWaiter && stored.current.inputs >= inputWaiter.n) {
          inputWaiter.resolve(true);
          inputWaiter = undefined;
        }
        setState((s) => ({ latex: e.target.value, n: s.n }));
      }}
    />
  );
};

const root = document.getElementById("root");
if (!root) throw new Error("The page has no #root");
createRoot(root).render(<Harness />);
