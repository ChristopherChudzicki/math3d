import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { SceneBuilder } from "@math3d/mock-api";
import { isMathGraphic } from "@math3d/mathitem-configs";
import { sampleFault } from "@math3d/validators";
import type { SampleFault } from "@math3d/validators";
import type { ImplicitSurfaceSpec, SurfaceSpec } from "@math3d/viewport-spec";
import invariant from "tiny-invariant";
import { trackGraphicSpec } from "@/test_util/renderGraphicSpec";
import { storeWithScene } from "@/test_util/storeWithScene";
import { useAppSelector } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import {
  mathScopeId,
  useMathResults,
} from "@/store/scene/evaluation/mathScope";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useSampleFaults } from "@/store/scene/evaluation/sampleFaults";
import { GraphicSpecReporter } from "./reporter";

type Store = ReturnType<typeof storeWithScene>;

const itemFunction = (params: string[], rhs: string) => ({
  type: "function" as const,
  params,
  rhs,
});

const ranges = (...exprs: string[]) => ({
  type: "array" as const,
  items: exprs.map((expr) => ({ type: "expr" as const, expr })),
});

const assignment = (lhs: string, rhs: string) => ({
  type: "assignment" as const,
  lhs,
  rhs,
});

/** What makes a graphic show only while `v` is true. */
const shownWhileV = {
  calculatedVisibility: "v",
  useCalculatedVisibility: true,
};

/**
 * A scene with variables for a graphic to read, so that changing one leaves
 * the graphic's functions as they are: `a = 1` for a domain to end at,
 * `b = 1` for an opacity, `n = 8` for a sample count and `v = 1` for a
 * visibility.
 */
const sceneWithVariables = () => {
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.variable({ value: assignment("a", "1") }, "a");
  folder.variable({ value: assignment("b", "1") }, "b");
  folder.variable({ value: assignment("n", "8") }, "n");
  folder.variable({ value: assignment("v", "1") }, "v");
  return { scene, folder };
};

const setVariable = (store: Store, name: string, rhs: string) =>
  act(() => {
    store.dispatch(
      actions.patchProperty({
        id: name,
        path: "/value",
        value: assignment(name, rhs),
      }),
    );
  });

const result = (store: Store, id: string, prop: string) =>
  store.mathScope.get().results.get(mathScopeId(id, prop));

describe("a graphic sampled as it renders", () => {
  test.each([
    {
      name: "a parametric curve",
      add: (folder: ReturnType<SceneBuilder["folder"]>) =>
        folder.parametricCurve(
          {
            ...shownWhileV,
            expr: itemFunction(["t"], String.raw`t>0?1:\left[t,t,t\right]`),
            domain: ranges(String.raw`\left[-1,a\right]`),
          },
          "g",
        ),
    },
    {
      name: "a vector field",
      add: (folder: ReturnType<SceneBuilder["folder"]>) =>
        folder.vectorField(
          {
            ...shownWhileV,
            expr: itemFunction(
              ["x", "y", "z"],
              String.raw`x>0?1:\left[x,y,z\right]`,
            ),
            domain: ranges(
              String.raw`\left[-1,a\right]`,
              String.raw`\left[-1,1\right]`,
              String.raw`\left[-1,1\right]`,
            ),
          },
          "g",
        ),
    },
  ])("$name has a fault only among the samples it draws", ({ add }) => {
    const { scene, folder } = sceneWithVariables();
    add(folder);
    const { store } = trackGraphicSpec(scene, "g");
    const expr = result(store, "g", "expr");
    expect(sampleFault(expr)).toBeDefined();

    setVariable(store, "v", "0");
    expect(sampleFault(expr)).toBeUndefined();
    setVariable(store, "v", "1");
    expect(sampleFault(expr)).toBeDefined();

    // Off the bad samples.
    setVariable(store, "a", "0");
    expect(sampleFault(expr)).toBeUndefined();
    // Cleared by a reset, not by being another function's.
    expect(result(store, "g", "expr")).toBe(expr);
  });
});

describe("a surface, which a renderer samples", () => {
  const setup = () => {
    const { scene, folder } = sceneWithVariables();
    folder.parametricSurface(
      {
        ...shownWhileV,
        color: "rainbow",
        opacity: "b",
        samples1: "n",
        expr: itemFunction(["u", "v"], String.raw`u>0?1:\left[u,v,0\right]`),
        colorExpr: itemFunction(
          ["X", "Y", "Z", "u", "v"],
          String.raw`u>0?\left[1,2\right]:0.5`,
        ),
        domain: {
          type: "array",
          items: [
            itemFunction(["v"], String.raw`\left[-1,a\right]`),
            itemFunction(["u"], String.raw`u>0?1:\left[0,1\right]`),
          ],
        },
      },
      "s",
    );
    const { store, specs } = trackGraphicSpec<SurfaceSpec>(scene, "s");
    /** As a renderer samples the latest spec: positions, then their colors. */
    const sample = () => {
      const spec = specs.at(-1);
      invariant(spec);
      [0, 1].forEach((U) => spec.colorAt(U, 0, spec.position(U, 0)));
    };
    sample();
    /** The second parameter's range function, as last evaluated. */
    const range = () =>
      (result(store, "s", "domain") as { value: unknown[] }).value[1];
    return {
      store,
      specs,
      sample,
      expr: result(store, "s", "expr"),
      colorExpr: result(store, "s", "colorExpr"),
      range,
    };
  };

  test("keeps its position faults through a style change, which samples only colors again", () => {
    const { store, specs, expr, colorExpr, range } = setup();
    [expr, colorExpr, range()].forEach((f) =>
      expect(sampleFault(f)).toBeDefined(),
    );
    setVariable(store, "b", "0.5");
    expect(specs.at(-1)?.position).toBe(specs[0].position);
    expect(sampleFault(expr)).toBeDefined();
    expect(sampleFault(range())).toBeDefined();
    expect(sampleFault(colorExpr)).toBeUndefined();
  });

  test.each([
    { change: "its sample count changes", name: "n", value: "16" },
    { change: "it is hidden", name: "v", value: "0" },
    { change: "its domain moves off the bad samples", name: "a", value: "0" },
  ])("forgets its position faults when $change", ({ name, value }) => {
    const { store, expr, range } = setup();
    setVariable(store, name, value);
    expect(sampleFault(expr)).toBeUndefined();
    expect(sampleFault(range())).toBeUndefined();
    expect(result(store, "s", "expr")).toBe(expr);
  });

  test("has its position faults again once it is shown and sampled again", () => {
    const { store, sample, expr, range } = setup();
    setVariable(store, "v", "0");
    setVariable(store, "v", "1");
    sample();
    expect(sampleFault(expr)).toBeDefined();
    expect(sampleFault(range())).toBeDefined();
  });
});

describe("an implicit surface, which a renderer samples", () => {
  const setup = () => {
    const { scene, folder } = sceneWithVariables();
    folder.implicitSurface(
      {
        ...shownWhileV,
        opacity: "b",
        samples: "n",
        lhs: itemFunction(["x", "y", "z"], String.raw`x>0?\left[1,2\right]:x`),
        rhs: itemFunction(["x", "y", "z"], String.raw`x>0?\left[1,2\right]:0`),
        domain: ranges(
          String.raw`\left[-1,a\right]`,
          String.raw`\left[-1,1\right]`,
          String.raw`\left[-1,1\right]`,
        ),
      },
      "s",
    );
    const { store, specs } = trackGraphicSpec<ImplicitSurfaceSpec>(scene, "s");
    specs[0].value(1, 0, 0);
    return {
      store,
      specs,
      lhs: result(store, "s", "lhs"),
      rhs: result(store, "s", "rhs"),
    };
  };

  test("keeps its faults through a style change, which samples nothing again", () => {
    const { store, specs, lhs, rhs } = setup();
    setVariable(store, "b", "0.5");
    expect(specs.at(-1)?.value).toBe(specs[0].value);
    expect(sampleFault(lhs)).toBeDefined();
    expect(sampleFault(rhs)).toBeDefined();
  });

  test.each([
    { change: "its sample count changes", name: "n", value: "16" },
    { change: "it is hidden", name: "v", value: "0" },
    { change: "its domain moves off the bad samples", name: "a", value: "0" },
  ])("forgets its faults when $change", ({ name, value }) => {
    const { store, lhs, rhs } = setup();
    setVariable(store, name, value);
    expect(sampleFault(lhs)).toBeUndefined();
    expect(sampleFault(rhs)).toBeUndefined();
    expect(result(store, "s", "lhs")).toBe(lhs);
  });

  test("is sampled again whenever its faults are forgotten", () => {
    const { store, specs, lhs } = setup();
    // The domain is evaluated again, to the same numbers: a renderer that
    // compared them would keep its mesh, and the fault would be gone for good.
    setVariable(store, "a", "1.0");
    expect(sampleFault(lhs)).toBeUndefined();
    expect(specs.at(-1)?.value).not.toBe(specs[0].value);
  });
});

test("a fault recorded while a graphic renders reaches a reader that is already mounted", async () => {
  const { scene, folder } = sceneWithVariables();
  folder.parametricCurve(
    {
      expr: itemFunction(["t"], String.raw`t>0?1:\left[t,t,t\right]`),
      domain: ranges(String.raw`\left[-1,a\right]`),
    },
    "c",
  );
  const store = storeWithScene(scene);
  const seen: (SampleFault | undefined)[] = [];
  const EXPR = ["expr"] as const;
  const Reader = () => {
    const { expr } = useMathResults(useMathScope(), "c", EXPR);
    const [fault] = useSampleFaults([expr]);
    if (seen.at(-1) !== fault) seen.push(fault);
    return null;
  };
  const Curve = () => {
    const item = useAppSelector((state) => state.scene.items.c);
    invariant(isMathGraphic(item));
    return <GraphicSpecReporter item={item} />;
  };
  render(
    <Provider store={store}>
      <Reader />
      <Curve />
    </Provider>,
  );
  await waitFor(() => expect(seen.at(-1)).toBeDefined());
  const first = seen.at(-1);

  // The curve samples again as it renders, and its first bad sample moves.
  setVariable(store, "a", "2");
  await waitFor(() => expect(seen.at(-1)?.args).not.toEqual(first?.args));
});
