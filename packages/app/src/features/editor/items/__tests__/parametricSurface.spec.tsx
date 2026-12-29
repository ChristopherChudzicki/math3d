import {
  MathItem,
  MathItemType as MIT,
  mathItemConfigs,
} from "@math3d/mathitem-configs";
import {
  act,
  assertInstanceOf,
  nodeId,
  renderTestApp,
  screen,
  user,
  within,
} from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";
import type { ParseableObjs, ParseableArray } from "@math3d/parser";
import { DetailedAssignmentError } from "@math3d/parser";
import invariant from "tiny-invariant";
import { setupItemTest } from "@/test_util/mathItems";

const func = (params: string[], rhs: string): ParseableObjs["function"] => ({
  type: "function",
  params,
  rhs,
});

const dom = (
  ...funcs: ParseableObjs["function"][]
): ParseableArray<ParseableObjs["function"]> => ({
  type: "array",
  items: funcs,
});

const config = mathItemConfigs[MIT.ParametricSurface];

const getParamNameInputs = (): [HTMLTextAreaElement, HTMLTextAreaElement] => {
  const zeroth = screen.getByLabelText("Name for 1st parameter");
  const first = screen.getByLabelText("Name for 2nd parameter");
  assertInstanceOf(zeroth, HTMLTextAreaElement);
  assertInstanceOf(first, HTMLTextAreaElement);
  return [zeroth, first];
};

const getDomainInputs = (
  itemElement: HTMLElement,
  dimension: 2 | 3,
): HTMLTextAreaElement[] => {
  const zeroth = within(itemElement).getByLabelText("Domain for 1st parameter");
  const first = within(itemElement).getByLabelText("Domain for 2nd parameter");
  assertInstanceOf(zeroth, HTMLTextAreaElement);
  assertInstanceOf(first, HTMLTextAreaElement);
  const result = [zeroth, first];
  if (dimension === 3) {
    const second = within(itemElement).getByLabelText(
      "Domain for 3rd parameter",
    );
    assertInstanceOf(second, HTMLTextAreaElement);
    result.push(second);
  }
  return result;
};

type DomFunc = (x: number) => [number, number];

test.each([
  {
    expression: {
      initial: func(["x", "y"], String.raw`\left[1+abc,0,0\right]`),
      expectedFinal: func(["abc", "y"], String.raw`\left[1+abc,0,0\right]`),
      expectedEval: (abc: number, _y: number): number[] => [1 + abc, 0, 0],
    },
    colorExpr: {
      initial: func(
        ["\\$x", "\\$y", "z", "x", "y"],
        String.raw`\operatorname{mod}\left(z,1\right)`,
      ),
      expectedFinal: func(
        ["x", "\\$y", "z", "abc", "y"],
        String.raw`\operatorname{mod}\left(z,1\right)`,
      ),
    },
    domain: {
      initial: dom(
        func(["y"], String.raw`\left[-5,5\right]`),
        func(["x"], String.raw`\left[-abc,abc\right]`),
      ),
      expectedFinal: dom(
        func(["y"], String.raw`\left[-5,5\right]`),
        func(["abc"], String.raw`\left[-abc,abc\right]`),
      ),
      expectedEval: [(_x: number) => [-5, 5], (abc: number) => [-abc, abc]],
    },
    param: { name: "abc", index: 0 },
  },
  {
    expression: {
      initial: func(["x", "y"], String.raw`\left[1+abc,0,0\right]`),
      expectedFinal: func(["x", "abc"], String.raw`\left[1+abc,0,0\right]`),
      expectedEval: (_x: number, abc: number) => [1 + abc, 0, 0],
    },
    colorExpr: {
      initial: func(
        ["\\$x", "\\$y", "z", "x", "y"],
        String.raw`\operatorname{mod}\left(z,1\right)`,
      ),
      expectedFinal: func(
        ["\\$x", "y", "z", "x", "abc"],
        String.raw`\operatorname{mod}\left(z,1\right)`,
      ),
    },
    domain: {
      initial: dom(
        func(["y"], String.raw`\left[-abc,abc\right]`),
        func(["x"], String.raw`\left[-5,5\right]`),
      ),
      expectedFinal: dom(
        func(["abc"], String.raw`\left[-abc,abc\right]`),
        func(["x"], String.raw`\left[-5,5\right]`),
      ),
      expectedEval: [(abc: number) => [-abc, abc], () => [-5, 5]],
    },
    param: { name: "abc", index: 1 },
  },
])(
  "Updating parameter names updates other fields appropriately",
  async ({ expression, param, domain, colorExpr }) => {
    const item = makeItem(MIT.ParametricSurface, {
      expr: expression.initial,
      domain: domain.initial,
      colorExpr: colorExpr.initial,
    });
    const id = nodeId(item);
    const scene = await seedDb.withSceneFromItems([item]);
    const { store } = await renderTestApp(`/${scene.key}`);

    await screen.findByLabelText("Name for 1st parameter");
    const mathScope = store.mathScope.get();
    // initiall there is an error since the expr RHS contains "abc" which is not a param name or defined variable
    expect(mathScope.errors.has(id("expr"))).toBe(true);
    const inputs = getParamNameInputs();
    await user.clear(inputs[param.index]);
    await user.click(inputs[param.index]);
    await user.paste(param.name);

    // assert store is updated correctly
    const editedItem = store.getState().scene.items[
      item.id
    ] as MathItem<MIT.ParametricSurface>;
    expect(editedItem.properties.expr).toEqual(expression.expectedFinal);
    expect(editedItem.properties.domain).toEqual(domain.expectedFinal);
    expect(editedItem.properties.colorExpr).toEqual(colorExpr.expectedFinal);

    // assert MathScope updated correctly
    const exprF = mathScope.results.get(id("expr"));
    invariant(exprF instanceof Function);

    const [x, y] = [Math.random(), Math.random()];
    expect(exprF(x, y)).toEqual(expression.expectedEval(x, y));

    const domExpectedEval = domain.expectedEval;
    const domActualEval = mathScope.results.get(id("domain")) as {
      value: DomFunc[];
    };
    const val = Math.random();
    expect(domActualEval.value[0](val)).toEqual(domExpectedEval[0](val));
    expect(domActualEval.value[1](val)).toEqual(domExpectedEval[1](val));
  },
);

test("color params give way to surface params named x, y, and come back", async () => {
  const { store, item } = await setupItemTest(MIT.ParametricSurface);
  const colorParams = () =>
    (store.getState().scene.items[item.id] as MathItem<MIT.ParametricSurface>)
      .properties.colorExpr.params;
  const renameParam = async (index: 0 | 1, name: string) => {
    const input = getParamNameInputs()[index];
    await user.clear(input);
    await user.click(input);
    await user.paste(name);
  };
  const rename = async ([first, second]: [string, string]) => {
    await renameParam(0, first);
    await renameParam(1, second);
  };

  await rename(["x", "y"]);
  expect(colorParams()).toEqual(["\\$x", "\\$y", "z", "x", "y"]);
  await rename(["u", "v"]);
  expect(colorParams()).toEqual(["x", "y", "z", "u", "v"]);
});

test.each([
  {
    expression: {
      initial: func(["x", "y"], String.raw`\left[1+abc,0,0\right]`),
      expectedFinal: func(["a+b", "y"], String.raw`\left[1+abc,0,0\right]`),
    },
    param: { name: "a+b", index: 0 },
  },
  {
    expression: {
      initial: func(["x", "y"], String.raw`\left[1+abc,0,0\right]`),
      expectedFinal: func(["x", "a+b"], String.raw`\left[1+abc,0,0\right]`),
    },
    param: { name: "a+b", index: 1 },
  },
])(
  "invalid var names also update the expression",
  async ({ expression, param }) => {
    const item = makeItem(MIT.ParametricSurface, { expr: expression.initial });
    const id = nodeId(item);
    const scene = await seedDb.withSceneFromItems([item]);
    const { store } = await renderTestApp(`/${scene.key}`);

    await screen.findByLabelText("Name for 1st parameter");
    const mathScope = store.mathScope.get();
    const inputs = getParamNameInputs();

    await user.clear(inputs[param.index]);
    await user.click(inputs[param.index]);
    await user.paste(param.name);

    const itemAfterEdit = store.getState().scene.items[
      item.id
    ] as MathItem<MIT.ParametricSurface>;
    expect(itemAfterEdit.properties.expr).toEqual(expression.expectedFinal);

    const fError = mathScope.errors.get(id("expr"));
    assertInstanceOf(fError, DetailedAssignmentError);
    expect(fError.lhs).toBeInstanceOf(Error);
  },
);

test.each([{ paramIndex: 0 }, { paramIndex: 1 }])(
  "when param name is invalid, error class is added, then removed when valid again",
  async ({ paramIndex }) => {
    const { form } = await setupItemTest(MIT.ParametricSurface, {
      expr: {
        params: ["x", "y"],
        rhs: String.raw`\left[x,y,0\right]`,
        type: "function",
      },
    });

    const exprInput = within(form).getByLabelText(config.properties.expr.label);

    const paramInput = getParamNameInputs()[paramIndex];
    await user.clear(paramInput);
    paramInput.focus();
    await user.paste("a+b");

    // param is invalid
    expect(paramInput).toHaveClass("has-error");
    /**
     * And no other fields are marked invalid.
     *
     * Other properties are invalid:
     *  - expr is now a function with invalid LHS
     *  - domain is now a function with invalid LHS
     *
     * But we only want to display the error with the parameter.
     */
    expect(form.querySelectorAll(".has-error")).toHaveLength(1);
    // A focused field's aria-invalid waits until typing pauses or focus leaves.
    act(() => paramInput.blur());
    expect(form.querySelectorAll("[aria-invalid=true]")).toHaveLength(1);

    await user.clear(paramInput);
    paramInput.focus();
    await user.paste("ab");
    // param is valid
    expect(paramInput).not.toHaveClass("has-error");
    // expr is not.. one var is definitely undefined
    expect(exprInput).toHaveClass("has-error");

    await user.clear(exprInput);
    exprInput.focus();
    await user.paste(String.raw`\left[1,1,1\right]`);
    expect(exprInput).not.toHaveClass("has-error");
  },
);

test("Empty parameter names show error in one spot", async () => {
  const { form } = await setupItemTest(MIT.ParametricSurface);

  await user.clear(getParamNameInputs()[0]);

  const maths = within(form)
    .getAllByRole("math")
    .filter((el) => el.classList.contains("has-error"));

  expect(maths).toHaveLength(1);
});

test("a parameter's range still evaluates while the other parameter has no name", async () => {
  const { item, store } = await setupItemTest(MIT.ParametricSurface);

  await user.clear(getParamNameInputs()[0]);

  const mathScope = store.mathScope.get();
  expect(mathScope.errors.has(nodeId(item)("domain"))).toBe(false);
});

test.each([
  {
    domain: {
      initial: dom(
        //
        func(["y"], String.raw`\left[-5,5\right]`),
        func(["x"], String.raw`\left[-x,x\right]`),
      ),
      expectedFinal: dom(
        //
        func(["y"], String.raw`\left[-2,2\right]`),
        func(["x"], String.raw`\left[-x,x\right]`),
      ),
      expectedEval: [
        //
        (_y: number) => [-2, 2],
        (x: number) => [-x, x],
      ],
    },
    change: { index: 0, value: String.raw`\left[-2,2\right]` },
  },
  {
    domain: {
      initial: dom(
        //
        func(["y"], String.raw`\left[-5,5\right]`),
        func(["x"], String.raw`\left[-x,x\right]`),
      ),
      expectedFinal: dom(
        //
        func(["y"], String.raw`\left[-5,5\right]`),
        func(["x"], String.raw`\left[-x^2,x^2\right]`),
      ),
      expectedEval: [
        (_y: number) => [-5, 5],
        (x: number) => [-(x ** 2), x ** 2],
      ],
    },
    change: { index: 1, value: String.raw`\left[-x^2,x^2\right]` },
  },
])(
  "Updating domain functions (ParametricSurface)",
  async ({ domain, change }) => {
    const { item, form, store } = await setupItemTest(MIT.ParametricSurface, {
      domain: domain.initial,
    });
    const domainInput = getDomainInputs(form, 2)[change.index];
    await user.clear(domainInput);
    await user.paste(change.value);

    const mathScope = store.mathScope.get();
    const id = nodeId(item);
    const domExpectedEval = domain.expectedEval;
    const domActualEval = mathScope.results.get(id("domain")) as {
      value: DomFunc[];
    };
    const val = Math.random();
    expect(domActualEval.value[0](val)).toEqual(domExpectedEval[0](val));
    expect(domActualEval.value[1](val)).toEqual(domExpectedEval[1](val));
  },
);

test.each([0, 1, 2])("Updating domain arrays (ImplicitSurface)", async (i) => {
  /**
   * Here we want to test updating the domain values when the domain values are
   * an array. Implicit Surfaces use array values rather than functions.
   *
   * (Right now, surfaces support function-based domains.)
   */
  const { item, form, store } = await setupItemTest(MIT.ImplicitSurface, {
    domain: {
      type: "array",
      items: [
        { type: "expr", expr: String.raw`\left[-5,5\right]` },
        { type: "expr", expr: String.raw`\left[-5,5\right]` },
        { type: "expr", expr: String.raw`\left[-5,5\right]` },
      ],
    },
  });
  const domainInput = getDomainInputs(form, 3)[i];
  await user.clear(domainInput);
  await user.paste(String.raw`\left[-2,2\right]`);

  const mathScope = store.mathScope.get();
  const id = nodeId(item);
  const domExpectedEval = [
    [-5, 5],
    [-5, 5],
    [-5, 5],
  ].map((arr, j) => (i === j ? [-2, 2] : arr));
  const domActualEval = mathScope.results.get(id("domain"));
  expect(domActualEval).toEqual(domExpectedEval);
});

test.each([
  {
    domainInitial: dom(
      //
      func(["y"], String.raw`\left[-5,5\right]+`),
      func(["x"], String.raw`\left[-x,x\right]`),
    ),
    errIndices: [0],
    errClass: AggregateError,
    errMatcher: expect.objectContaining({
      errors: expect.objectContaining({
        0: expect.objectContaining({
          rhs: expect.objectContaining({
            message: expect.stringMatching(/Unexpected end of expression/),
          }),
        }),
      }),
    }),
  },
  {
    domainInitial: dom(
      //
      func(["y"], String.raw`\left[0,a+b\right]`),
      func(["x"], String.raw`\left[0,x\right]`),
    ),
    errIndices: [0],
    errClass: AggregateError,
    errMatcher: expect.objectContaining({
      errors: expect.objectContaining({
        0: expect.objectContaining({
          message: "Undefined symbols \\(a\\), \\(b\\)",
        }),
      }),
    }),
  },
  {
    domainInitial: dom(
      //
      func(["y"], String.raw`\left[0,y\right]`),
      func(["x"], String.raw`\left[0,x\right]`),
    ),
    errIndices: [0, 1],
    errClass: Error,
    errMatcher: expect.objectContaining({
      message: "Cyclic Dependency: Both domain functions depend on each other.",
    }),
  },
])(
  "Domain functions errors",
  async ({ domainInitial, errClass, errIndices, errMatcher }) => {
    const { form, store, item } = await setupItemTest(MIT.ParametricSurface, {
      domain: domainInitial,
    });

    const errCount = errIndices.length;
    expect(form.querySelectorAll("[aria-invalid=true]")).toHaveLength(errCount);
    expect(form.querySelectorAll(".has-error")).toHaveLength(errCount);
    const domainInputs = getDomainInputs(form, 2);
    errIndices.forEach((i) => {
      expect(domainInputs[i]).toHaveClass("has-error");
      expect(domainInputs[i]).toHaveAttribute("aria-invalid", "true");
    });

    const mathScope = store.mathScope.get();
    const id = nodeId(item);

    const error = mathScope.errors.get(id("domain"));
    expect(error).toBeInstanceOf(errClass);
    expect(error).toEqual(errMatcher);
  },
);
