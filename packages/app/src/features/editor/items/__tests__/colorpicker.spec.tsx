import {
  MathItem,
  MathItemType as MIT,
  isMathGraphic,
} from "@math3d/mathitem-configs";
import { act, renderTestApp, screen, waitFor, within } from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";
import userEvent from "@testing-library/user-event";
import { getTimedEvents } from "@math3d/test-utils";
import colorStatusStyles from "@/features/editor/items/ColorStatus/ColorStatus.module.css";

/**
 * Add an item to mathItems store and return some helpers for finding relevant
 * elements + data.
 */
const setup = async <R extends MIT>(
  type: R,
  itemProps: Partial<MathItem<R>["properties"]> = {},
) => {
  const user = userEvent.setup();
  const item = makeItem(type, itemProps);
  const scene = await seedDb.withSceneFromItems([item]);
  const { store } = await renderTestApp(`/${scene.key}`);

  const findButton = () =>
    screen.findByRole("button", { name: "Show Graphic" });
  const findTextInput = () => screen.findByTitle("Custom Color Input");
  const getAllSwatches = () => {
    const dialog = screen.getByRole("dialog", { name: "Color" });
    return within(dialog).getAllByRole("button", {
      name: (name) => name !== "Close",
    });
  };
  const openDialog = async () => {
    await getTimedEvents(user).pointerPrimary({
      target: await findButton(),
      duration: 500,
    });
    return screen.findByRole("dialog", { name: "Color" });
  };
  const getItem = () => store.getState().scene.items[item.id] as MathItem<R>;

  return {
    user,
    getItem,
    findButton,
    findTextInput,
    getAllSwatches,
    openDialog,
  };
};

test("short clicks on indicator toggle visibility", async () => {
  const { findButton, getItem, user } = await setup(MIT.Point);
  const button = await findButton();
  expect(getItem().properties.visible).toBe(true);
  await user.click(button);
  expect(getItem().properties.visible).toBe(false);
  await user.click(await findButton());
  expect(getItem().properties.visible).toBe(true);
});

test.each([
  { type: MIT.Point, color: "#3090ff", dark: false, onGradient: false },
  { type: MIT.Point, color: "#f1c40f", dark: true, onGradient: false },
  {
    type: MIT.ExplicitSurface,
    color: "rainbow",
    dark: false,
    onGradient: true,
  },
])(
  "the icon on a $color indicator suits its color",
  async ({ type, color, dark, onGradient }) => {
    const { findButton } = await setup(type, { color });
    const { classList } = within(await findButton()).getByRole("img", {
      hidden: true,
    });
    expect(classList.contains(colorStatusStyles.dark)).toBe(dark);
    expect(classList.contains(colorStatusStyles.onGradient)).toBe(onGradient);
  },
);

test("the indicator's tooltip says what a click and a long press do", async () => {
  const { findButton, user } = await setup(MIT.Point);
  const button = await findButton();
  // Focus opens it at once; hovering waits 800 ms.
  const expectTooltip = async (text: string) => {
    act(() => button.focus());
    await waitFor(() => expect(button).toHaveAccessibleDescription(text));
  };

  await expectTooltip("Click to hide. Press and hold to change color.");

  await user.click(button);
  act(() => button.blur());
  await expectTooltip("Click to show. Press and hold to change color.");
});

test("long press opens color picker dialog", async () => {
  const { findButton, getItem, getAllSwatches, user } = await setup(MIT.Point);
  const timedEvents = getTimedEvents(user);
  const button = await findButton();
  expect(getItem().properties.visible).toBe(true);
  expect(screen.queryByRole("dialog")).toBe(null);
  await timedEvents.pointerPrimary({
    target: button,
    duration: 500,
  });
  expect(screen.getByRole("dialog")).toBeDefined();
  // Still visible; long-press does not trigger normal click handler
  expect(getItem().properties.visible).toBe(true);
  const swatches = getAllSwatches();
  expect(swatches).toHaveLength(10);
});

test("clicking a swatch sets item to that color", async () => {
  const { findButton, getItem, getAllSwatches, user } = await setup(MIT.Point);
  const timedEvents = getTimedEvents(user);

  const button = await findButton();
  expect(getItem().properties.color).toBe("#3090ff");
  await timedEvents.pointerPrimary({
    target: button,
    duration: 500,
  });
  const swatches = getAllSwatches();
  await user.click(swatches[8]);
  expect(getItem().properties.color).toBe("#e74c3c");
});

test.each([
  { key: "Enter", hold: "{Enter>8}", release: "{/Enter}" },
  { key: "Space", hold: "[Space>8]", release: "[/Space]" },
])(
  "holding $key on the indicator opens the color dialog while held and leaves it open",
  async ({ hold, release }) => {
    const { findButton, getItem } = await setup(MIT.Point);
    // Spaced keydowns, so the held key repeats past the long-press threshold.
    const user = userEvent.setup({ delay: 100 });
    const button = await findButton();
    const { color, visible } = getItem().properties;
    act(() => button.focus());

    await user.keyboard(hold);
    const dialog = await screen.findByRole("dialog", { name: "Color" });
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Close" }),
      ).toHaveFocus(),
    );
    await user.keyboard(release);

    expect(dialog).toBeInTheDocument();
    expect(getItem().properties).toMatchObject({ color, visible });
  },
);

test("Escape closes the color dialog", async () => {
  const { openDialog, user } = await setup(MIT.Point);
  const dialog = await openDialog();

  await user.keyboard("{Escape}");

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

test("Tab cycles within the color dialog", async () => {
  const { openDialog, user } = await setup(MIT.Point);
  const dialog = await openDialog();
  await user.click(
    within(dialog).getByRole("textbox", { name: "Custom Color" }),
  );

  await user.tab();

  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus(),
  );
});

test("clicking the indicator while the color dialog is open only closes the dialog", async () => {
  const { findButton, getItem, openDialog, user } = await setup(MIT.Point);
  const button = await findButton();
  const dialog = await openDialog();

  await user.click(button);

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(getItem().properties.visible).toBe(true);
});

test("the Color setting in More Settings opens a nested color dialog", async () => {
  const { getItem, user } = await setup(MIT.Point);
  await user.click(
    await screen.findByRole("button", { name: "More Settings" }),
  );
  const settings = await screen.findByRole("dialog", {
    name: "Point Settings",
  });

  await user.click(
    within(settings).getByRole("button", { name: "Color Blue" }),
  );
  const colorDialog = await screen.findByRole("dialog", { name: "Color" });
  await user.click(within(colorDialog).getByRole("button", { name: "Red" }));
  expect(getItem().properties.color).toBe("#e74c3c");

  await user.keyboard("{Escape}");

  await waitFor(() => expect(colorDialog).not.toBeInTheDocument());
  expect(settings).toBeInTheDocument();
  within(settings).getByRole("button", { name: "Color Red" });
});

const graphicTypes = Object.values(MIT).filter((type) =>
  isMathGraphic(makeItem(type)),
);

test.each(graphicTypes)("More Settings for %s lists Color", async (type) => {
  const { user } = await setup(type);

  await user.click(
    await screen.findByRole("button", { name: "More Settings" }),
  );

  const settings = await screen.findByRole("dialog", { name: /Settings$/ });
  within(settings).getByRole("button", { name: /^Color / });
});

test("Setting colorExpr for surfaces", async () => {
  const { findButton, getItem, user } = await setup(MIT.ExplicitSurface, {
    colorExpr: {
      type: "function",
      params: ["a", "b", "z"],
      rhs: String.raw`\operatorname{mod}\left(a,2\right)`,
    },
    expr: {
      type: "function",
      params: ["a", "b"],
      rhs: "a^2+b^2",
    },
    domain: {
      type: "array",
      items: [
        {
          type: "function",
          params: ["b"],
          rhs: String.raw`\left[-2,2\right]`,
        },
        {
          type: "function",
          params: ["a"],
          rhs: String.raw`\left[-2,2\right]`,
        },
      ],
    },
  });
  const timedEvents = getTimedEvents(user);
  await timedEvents.pointerPrimary({
    target: await findButton(),
    duration: 500,
  });

  const dialog = await screen.findByRole("dialog");

  await user.click(within(dialog).getByRole("tab", { name: "Color Map" }));

  within(dialog).getByText("f(a, b, z) =", { selector: "math-span" });

  const exprInput = within(dialog).getByRole("math", {
    name: "Color Expression",
  });

  // Shows correct text
  expect(exprInput).toHaveValue(String.raw`\operatorname{mod}\left(a,2\right)`);
  await user.click(exprInput);
  await user.paste("+0.1");
  // updates UI
  expect(exprInput).toHaveValue(
    String.raw`\operatorname{mod}\left(a,2\right)+0.1`,
  );
  // updates store
  expect(getItem().properties.colorExpr.rhs).toBe(
    String.raw`\operatorname{mod}\left(a,2\right)+0.1`,
  );
});

const surface = makeItem(MIT.ExplicitSurface).properties;

test.each([
  {
    side: "its own text, when its parameters have one too",
    props: {
      colorExpr: { ...surface.colorExpr, rhs: "z=1" },
      expr: { ...surface.expr, params: ["x", "x"] },
    },
    message: /Remove "z ="/,
  },
  {
    side: "its parameters, which the surface's parameters give it",
    props: { expr: { ...surface.expr, params: ["x", "x"] } },
    message: /Parameter names must be unique/,
  },
])(
  "the color expression field shows the error in $side",
  async ({ props, message }) => {
    const { openDialog, user } = await setup(MIT.ExplicitSurface, props);
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole("tab", { name: "Color Map" }));
    const exprInput = within(dialog).getByRole("math", {
      name: "Color Expression",
    });
    await user.click(exprInput);
    expect(exprInput).toHaveAccessibleDescription(message);
  },
);

test.each([
  { props: { color: "rainbow" }, name: "Rainbow, from 0 to 1" },
  // A surface's default color.
  { props: {}, name: "Blue for every value" },
])("the Color Map tab shows a bar of $name", async ({ props, name }) => {
  const { openDialog, user } = await setup(MIT.ExplicitSurface, props);
  const dialog = await openDialog();
  await user.click(within(dialog).getByRole("tab", { name: "Color Map" }));
  within(dialog).getByRole("img", { name });
});
