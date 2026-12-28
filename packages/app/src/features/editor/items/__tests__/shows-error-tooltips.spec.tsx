import { waitFor } from "@testing-library/react";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { screen, renderTestApp, act, user } from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";

/**
 *
 * @deprecated Avoid explicit waits in tests. Use retries instead.
 */
const shortSleep = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 15);
  });

const findTooltip = () => screen.findByRole("tooltip");
const queryTooltip = () => screen.queryByRole("tooltip");

test.each([
  {
    getInput: () => screen.findByLabelText("Value (left-hand side)"),
    item: makeItem(MIT.Variable, {
      value: { lhs: "a+", rhs: "1", type: "assignment" },
    }),
    errMatcher: /Invalid left-hand side/,
  },
  {
    getInput: () => screen.findByLabelText("Switch name"),
    item: makeItem(MIT.BooleanVariable, {
      value: { lhs: "a+", rhs: "true", type: "assignment" },
    }),
    errMatcher: /Invalid left-hand side/,
  },
  {
    getInput: () => screen.findByLabelText("Value (right-hand side)"),
    item: makeItem(MIT.Variable, {
      value: { lhs: "a", rhs: "1+", type: "assignment" },
    }),
    errMatcher: /Unexpected end of expression/,
  },
  {
    getInput: async () => {
      await user.click(
        await screen.findByRole("button", { name: "More Settings" }),
      );
      return screen.findByLabelText("Math Expression for: Label Visible");
    },
    item: makeItem(MIT.Point, { labelVisible: "true+" }),
    errMatcher: /Unexpected end of expression/,
  },
  {
    getInput: () => screen.findByLabelText("Min"),
    item: makeItem(MIT.Axis, { min: "1+" }),
    errMatcher: /Unexpected end of expression/,
  },
  // {
  //   getInput: () => screen.getByLabelText("Coordinates"),
  //   item: makeItem(MIT.Point, { coords: "[1,2,3] + " }),
  //   errMatcher: /Unexpected end of expression/,
  // },
])(
  "An error shows in a tooltip only while its field has focus, and describes the field after focus leaves",
  async ({ getInput, item, errMatcher }) => {
    const scene = await seedDb.withSceneFromItems([item]);
    await renderTestApp(`/${scene.key}`);
    const theInput = await getInput();

    // not initially shown
    expect(queryTooltip()).not.toBeInTheDocument();

    // shown when focused
    act(() => theInput.focus());

    const tooltip = await findTooltip();
    expect(tooltip).toHaveTextContent(errMatcher);
    expect(theInput).toHaveAccessibleDescription(errMatcher);

    // not shown after blur
    act(() => theInput.blur());
    await waitFor(() => expect(tooltip).not.toBeInTheDocument());
    expect(theInput).toHaveAccessibleDescription(errMatcher);
    expect(theInput).toBeInvalid();
  },
);

const halfTypedName = makeItem(MIT.Variable, {
  value: { lhs: "a+", rhs: "2é+1", type: "assignment" },
});

test.each([
  {
    label: "Coordinates",
    item: makeItem(MIT.Point, { coords: "2é+1" }),
    isCritical: true,
  },
  { label: "Value (left-hand side)", item: halfTypedName, isCritical: false },
  { label: "Value (right-hand side)", item: halfTypedName, isCritical: true },
])(
  "The tooltip says the scene cannot be saved only for math the API refuses: $label",
  async ({ label, item, isCritical }) => {
    const scene = await seedDb.withSceneFromItems([item]);
    await renderTestApp(`/${scene.key}`);
    const theInput = await screen.findByLabelText(label);
    act(() => theInput.focus());

    const tooltip = await findTooltip();
    const critical =
      "Critical error: The scene cannot be saved until this is fixed.";
    expect(tooltip.textContent?.includes(critical)).toBe(isCritical);
    expect(theInput).toHaveAccessibleDescription(
      isCritical
        ? expect.stringContaining(critical)
        : expect.not.stringContaining(critical),
    );
  },
);

test("Widget does not show a tooltip when focused if no error", async () => {
  const item = makeItem(MIT.Point, {
    coords: String.raw`\left[1,2,3\right]+1`,
  });
  const scene = await seedDb.withSceneFromItems([item]);
  await renderTestApp(`/${scene.key}`);

  const theInput = await screen.findByLabelText("Coordinates");

  // not initially shown
  expect(queryTooltip()).not.toBeInTheDocument();

  // shown when focused
  act(() => theInput.focus());
  // if the tooltip was going to show, it would show asynchronously in reaction
  // to the focus event. So wait just a sec before checking.
  await shortSleep();
  expect(queryTooltip()).not.toBeInTheDocument();

  // not shown after blur
  act(() => theInput.blur());
  await shortSleep();
  expect(queryTooltip()).not.toBeInTheDocument();
});
