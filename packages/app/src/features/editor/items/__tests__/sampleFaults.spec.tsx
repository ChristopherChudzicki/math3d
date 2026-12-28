import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import type { ParseableObjs } from "@math3d/parser";
import { getTimedEvents } from "@math3d/test-utils";
import userEvent from "@testing-library/user-event";
import { act, screen, waitFor, within } from "@/test_util";
import { setupItemTest } from "@/test_util/mathItems";
import { actions } from "@/store/scene/state/scene.slice";
import { mathScopeId } from "@/store/scene/evaluation/mathScope";

const func = (params: string[], rhs: string): ParseableObjs["function"] => ({
  type: "function",
  params,
  rhs,
});

type Store = Awaited<ReturnType<typeof setupItemTest>>["store"];

const result = (store: Store, item: MathItem, prop: string) =>
  store.mathScope.get().results.get(mathScopeId(item.id, prop));

const patch = (store: Store, item: MathItem, path: string, value: unknown) =>
  act(() => {
    store.dispatch(actions.patchProperty({ id: item.id, path, value }));
  });

/**
 * Calls a validated function as a renderer does to sample it. A fault it
 * records reaches the form a moment later.
 */
const sample = (call: () => unknown) =>
  act(async () => {
    call();
  });

/** Focuses `input` and waits for its description, its error, to say `text`. */
const expectDescribedBy = async (input: HTMLElement, text: string) => {
  act(() => input.focus());
  await waitFor(
    () =>
      expect(input).toHaveAccessibleDescription(expect.stringContaining(text)),
    // A focused field's description waits for a pause in typing.
    { timeout: 2000 },
  );
};

/**
 * Each sets up a field whose function has a fault from a sample, as a
 * renderer takes one. `mistype`, where a test needs it, then gives the field
 * text that doesn't parse.
 */
const fields = {
  expression: async () => {
    const { item, form, store } = await setupItemTest(MIT.ParametricCurve, {
      expr: func(["t"], String.raw`t>0?1:\left[t,t,t\right]`),
    });
    const expr = result(store, item, "expr") as (t: number) => unknown;
    await sample(() => expr(0.5));
    return {
      input: within(form).getByLabelText("Expression"),
      mistype: () => patch(store, item, "/expr", func(["t"], "t+")),
    };
  },
  implicitSide: async () => {
    const { item, form, store } = await setupItemTest(MIT.ImplicitSurface, {
      lhs: func(["x", "y", "z"], String.raw`\left[x,y\right]`),
    });
    const lhs = result(store, item, "lhs") as (...xyz: number[]) => unknown;
    await sample(() => lhs(1, 2, 3));
    return {
      input: within(form).getByLabelText("Left-hand side"),
    };
  },
  range: async () => {
    const ranges = (second: string) => ({
      type: "array",
      items: [func(["v"], String.raw`\left[0,1\right]`), func(["u"], second)],
    });
    const { item, form, store } = await setupItemTest(MIT.ParametricSurface, {
      domain: ranges("u") as never,
    });
    const domain = result(store, item, "domain") as {
      value: ((other: number) => unknown)[];
    };
    await sample(() => domain.value[1](0.5));
    return {
      input: within(form).getByLabelText("Domain for 2nd parameter"),
      mistype: () => patch(store, item, "/domain", ranges("u+")),
    };
  },
  colorExpression: async () => {
    const user = userEvent.setup();
    const params = ["\\$x", "\\$y", "z", "u", "v"];
    const { item, store } = await setupItemTest(MIT.ParametricSurface, {
      colorExpr: func(params, String.raw`\left[z,u\right]`),
    });
    const colorExpr = result(store, item, "colorExpr") as (
      ...args: number[]
    ) => unknown;
    await sample(() => colorExpr(1, 2, 3, 4, 5));
    await getTimedEvents(user).pointerPrimary({
      target: await screen.findByRole("button", { name: "Show Graphic" }),
      duration: 500,
    });
    const dialog = await screen.findByRole("dialog", { name: "Color" });
    await user.click(within(dialog).getByRole("tab", { name: "Color Map" }));
    return {
      input: within(dialog).getByRole("math", { name: "Color Expression" }),
      mistype: () => patch(store, item, "/colorExpr", func(params, "z+")),
    };
  },
};

test.each([
  {
    name: "an expression",
    setup: fields.expression,
    message: "At t = 0.5: Expected a vector with 3 components, got a number",
  },
  {
    name: "a side of an implicit surface",
    setup: fields.implicitSide,
    message:
      "At (x, y, z) = (1, 2, 3): Expected a number, got a vector with 2 components",
  },
  {
    name: "a parameter's range",
    setup: fields.range,
    message: "At u = 0.5: Expected a vector with 2 components, got a number",
  },
  {
    name: "a color expression",
    setup: fields.colorExpression,
    message:
      // mathlive's mock speaks LaTeX as it is.
      "At (\\$x, \\$y, z, u, v) = (1, 2, 3, 4, 5): Expected a number, got a vector with 2 components",
  },
])(
  "$name shows where a sample of it has no value",
  async ({ setup, message }) => {
    const { input } = await setup();
    await expectDescribedBy(input, message);
  },
);

// While a field's text doesn't parse, its last function is kept, and with it
// that function's fault.
test.each([
  { name: "an expression", setup: fields.expression },
  { name: "a parameter's range", setup: fields.range },
  { name: "a color expression", setup: fields.colorExpression },
])(
  "$name shows its error, not its last function's fault",
  async ({ setup }) => {
    const { input, mistype } = await setup();
    await expectDescribedBy(input, "At ");
    mistype();
    await expectDescribedBy(input, "Unexpected end of expression");
  },
);

test("a range that the other parameter doesn't change shows its fault without naming a point", async () => {
  const { item, form, store } = await setupItemTest(MIT.ParametricSurface, {
    domain: {
      type: "array",
      items: [func(["v"], "5"), func(["u"], String.raw`\left[0,1\right]`)],
    },
  });
  const domain = result(store, item, "domain") as {
    value: ((other: number) => unknown)[];
  };
  // As a surface samples it: once, at a stand-in for the other parameter.
  await sample(() => domain.value[0](0));
  const input = within(form).getByLabelText("Domain for 1st parameter");
  await expectDescribedBy(
    input,
    "Expected a vector with 2 components, got a number",
  );
  expect(screen.getByRole("tooltip")).not.toHaveTextContent("At");
});
