import { act, waitFor } from "@testing-library/react";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import {
  assertInstanceOf,
  nodeId,
  renderTestApp,
  screen,
  user,
  within,
} from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";

/**
 * Sets up test scenario for MathBoolean:
 *  1. Render App with single Point
 *  2. Open Settings form
 *  3. Return form as HTML element `settings`
 */
const setup = async (initialValue: string) => {
  const point = makeItem(MIT.Point, { labelVisible: initialValue });
  const id = nodeId(point);
  const scene = await seedDb.withSceneFromItems([point]);
  const { store } = await renderTestApp(`/${scene.key}`);

  await user.click(await screen.findByLabelText("More Settings"), {
    pointerEventsCheck: 0,
  });
  const mathScope = store.mathScope.get();
  const settings = await screen.findByRole("dialog", {
    name: "Point Settings",
  });
  const booleanControl = within(settings).getByLabelText("Label Visible");

  const getValue = () => mathScope.results.get(id("labelVisible"));

  const findToggle = () =>
    within(booleanControl).findByRole("switch", {
      name: "Toggle property: Label Visible",
    });
  const getReset = () =>
    within(booleanControl).getByRole("button", { name: "Reset" });
  const queryReset = () =>
    within(booleanControl).queryByRole("button", { name: "Reset" });

  const findUseExpr = async (): Promise<HTMLButtonElement> => {
    const text = "Use Expression";
    const toggle = await within(booleanControl).findByText(text);
    assertInstanceOf(toggle, HTMLButtonElement);
    return toggle;
  };
  const queryUseExpr = (): HTMLElement | null => {
    const text = "Use Expression";
    return within(booleanControl).queryByText(text);
  };

  const findExpr = async (): Promise<HTMLTextAreaElement> => {
    const title = "Math Expression for: Label Visible";
    const expr = await within(settings).findByLabelText(title);
    assertInstanceOf(expr, HTMLTextAreaElement);
    return expr;
  };

  return {
    settings,
    mathScope,
    getValue,
    findToggle,
    getReset,
    findUseExpr,
    queryUseExpr,
    findExpr,
    queryReset,
  };
};

test("clicking switch toggles the value when switch is enabled", async () => {
  const { getValue, findToggle } = await setup("false");
  expect(getValue()).toBe(false);

  const toggle = await findToggle();
  expect(toggle).not.toHaveAttribute("aria-disabled", "true");
  await user.click(toggle, { pointerEventsCheck: 0 });
  expect(getValue()).toBe(true);
});

test.each([
  { showUseExpression: true, initialValue: "false" },
  { showUseExpression: true, initialValue: "true" },
  { showUseExpression: false, initialValue: "!true" },
])(
  'Shows "Use Expression" button iff switch is enabled (switch value computed)',
  async ({ initialValue, showUseExpression }) => {
    const { settings } = await setup(initialValue);
    const text = "Use Expression";
    const visible = within(settings).getByLabelText("Label Visible");
    const useExpression = within(visible).queryByText(text);
    expect(useExpression instanceof HTMLButtonElement).toBe(showUseExpression);
  },
);

describe("When the switch is initially enabled", () => {
  test.each(["false", "true"])(
    'enabled if value is "false" or "true"',
    async (initialValue) => {
      const { findToggle } = await setup(initialValue);
      expect(await findToggle()).not.toHaveAttribute("aria-disabled", "true");
    },
  );

  test('disabled if value is not "false" or "true"', async () => {
    const { findToggle } = await setup("!false");
    expect(await findToggle()).toHaveAttribute("aria-disabled", "true");
  });
  test("a computed switch explains why it is disabled", async () => {
    const { findToggle } = await setup("1<2");
    const toggle = await findToggle();
    const note =
      "Value is computed by expression. Reset to re-enable toggle switch control.";
    expect(toggle).toHaveAccessibleDescription(note);

    await user.hover(toggle);

    expect(await screen.findByRole("tooltip")).toHaveTextContent(note);
    expect(toggle).toHaveAccessibleDescription(note);
  });
});

test('Clicking "Use Expression" shows MathField and Reset', async () => {
  const { findExpr, getReset, queryReset, findUseExpr } = await setup("false");

  expect(queryReset()).toBe(null);
  await user.click(await findUseExpr(), { pointerEventsCheck: 0 });

  getReset();
  await findExpr();
  await expect(findUseExpr).rejects.toBeTruthy();
});

test('Shows "Reset" button when switch is computed', async () => {
  const { queryReset, queryUseExpr, findExpr, getReset, findUseExpr } =
    await setup("!false");
  const expr = await findExpr();
  const reset = getReset();

  expect(queryUseExpr()).toBe(null);
  await user.click(reset, { pointerEventsCheck: 0 });
  expect(await findUseExpr()).toHaveTextContent("Use Expression");
  await findUseExpr();
  await waitFor(() => {
    expect(expr).not.toBeVisible();
  });
  expect(queryReset()).toBe(null);
});

test("Clicking reset enables the switch and keeps its value", async () => {
  const { getReset, findToggle, findUseExpr, findExpr } = await setup("1<2");

  await user.click(getReset(), { pointerEventsCheck: 0 });
  const toggle = await findToggle();
  expect(toggle).not.toHaveAttribute("aria-disabled", "true");
  expect(toggle).toHaveAttribute("aria-checked", "true");
  await user.click(await findUseExpr(), { pointerEventsCheck: 0 });
  expect(await findExpr()).toHaveValue("true");
});

test('"Use Expression" and Reset hand keyboard focus to each other', async () => {
  const { getReset, findUseExpr } = await setup("false");

  const useExpr = await findUseExpr();
  act(() => useExpr.focus());
  await user.keyboard("{Enter}");
  expect(getReset()).toHaveFocus();

  await user.keyboard("{Enter}");
  expect(await findUseExpr()).toHaveFocus();
});
