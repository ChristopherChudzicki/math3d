import { Profiler } from "react";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { http } from "msw/http";
import { delay } from "msw/utils/delay";
import { assert, expect, test, vi } from "vitest";
import { makeItem, seedDb, urls } from "@math3d/mock-api";
import { server } from "@math3d/mock-api/node";
import { addableTypes, MathItemType as MIT } from "@math3d/mathitem-configs";
import { act, renderTestApp, screen, user, waitFor, within } from "@/test_util";
import { addItem, setupItemTest } from "@/test_util/mathItems";
import { actions } from "@/store/scene/state/scene.slice";
import AddObjectButton from "./AddObjectButton";
import { entries } from "./entries";

const openMenu = async () => {
  await renderTestApp("/");
  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  return screen.findByRole("menu", { name: "Add Object" });
};

const GROUPS = [
  {
    heading: "Points and curves",
    items: [
      ["Point", ""],
      ["Line", ""],
      ["Vector", ""],
      ["Parametric Curve", "\\vec{r}(t)"],
    ],
  },
  {
    heading: "Surfaces and fields",
    items: [
      ["Explicit Surface", "z=f(x,y)"],
      ["Explicit Surface (Polar)", "z=f(r,\\theta)"],
      ["Implicit Surface", "f(x,y,z)=g(x,y,z)"],
      ["Parametric Surface", "\\vec{r}(u,v)"],
      ["Vector Field", "\\vec{F}(x,y,z)"],
    ],
  },
  {
    heading: "Definitions",
    items: [
      ["Variable or Function", "f(x)=x^2"],
      ["Piecewise Function", ""],
      ["Variable Slider", ""],
      ["Toggle Switch", ""],
    ],
  },
];

test("Add Object groups the types, each described by its equation", async () => {
  const menu = await openMenu();

  GROUPS.forEach(({ heading, items }) => {
    const group = within(menu).getByRole("group", { name: heading });
    const found = within(group).getAllByRole("menuitem");
    expect(found).toHaveLength(items.length);
    items.forEach(([name, equation], i) => {
      expect(found[i]).toHaveAccessibleName(name);
      expect(found[i]).toHaveAccessibleDescription(equation);
    });
  });
  expect(within(menu).getAllByRole("menuitem").at(-1)).toHaveAccessibleName(
    "Folder",
  );
});

test("Every addable type is in the menu", () => {
  const types = entries.map(({ payload }) => payload.type);
  expect(addableTypes.filter((type) => !types.includes(type))).toEqual([]);
});

test("Each graphic's menu item has the icon its dot has", async () => {
  const items = [makeItem(MIT.Point), makeItem(MIT.Vector)];
  const { key } = await seedDb.withSceneFromItems(items);
  await renderTestApp(`/${key}`);
  const iconIn = (el: HTMLElement) =>
    within(el).getByRole("img", { hidden: true }).innerHTML;
  const dots = await screen.findAllByRole("button", { name: "Show Graphic" });
  const [point, vector] = dots.map(iconIn);
  expect(point).not.toBe(vector);

  await user.click(screen.getByRole("button", { name: "Add Object" }));
  const menu = await screen.findByRole("menu", { name: "Add Object" });
  const menuItem = (name: string) =>
    within(menu).getByRole("menuitem", { name });
  expect(iconIn(menuItem("Point"))).toBe(point);
  expect(iconIn(menuItem("Vector"))).toBe(vector);
});

test("Piecewise Function adds a Variable holding a two-piece cases", async () => {
  const { store } = await renderTestApp("/");
  await user.click(await screen.findByRole("button", { name: "Add Object" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Piecewise Function" }),
  );
  const { items, activeItemId } = store.getState().scene;
  assert(activeItemId);
  expect(items[activeItemId]).toMatchObject({
    type: MIT.Variable,
    properties: {
      description: "Piecewise Function",
      value: {
        type: "assignment",
        lhs: "f\\left(x\\right)",
        rhs: String.raw`\begin{cases}\placeholder{}&\placeholder{}\\\placeholder{}&\text{otherwise}\end{cases}`,
      },
    },
  });
});

test("Add Object opens nothing until the scene has loaded", async () => {
  const { key } = await seedDb.withSceneFromItems([makeItem(MIT.Point)]);
  server.use(http.get(urls.scenes.detail, () => delay("infinite")));
  await renderTestApp(`/${key}`);
  const button = await screen.findByRole("button", { name: "Add Object" });

  await user.click(button);
  act(() => button.focus());
  await user.keyboard("{Enter}");

  expect(screen.queryByRole("menu")).toBeNull();
  // Going to another scene must not drop focus to the page.
  expect(button).toHaveFocus();
});

test("Escape returns to Add Object, even after an earlier add", async () => {
  await renderTestApp("/");
  const button = await screen.findByRole("button", { name: "Add Object" });
  await addItem("Point");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  await user.click(button);
  await screen.findByRole("menu");

  await user.keyboard("{Escape}");

  await waitFor(() => expect(button).toHaveFocus());
});

// A playing slider's value changes on every frame.
test("Add Object doesn't render again as the selected slider's value changes", async () => {
  const { item, form, store } = await setupItemTest(MIT.VariableSlider);
  await user.click(form);
  const onRender = vi.fn();
  render(
    <Provider store={store}>
      <Profiler id="button" onRender={onRender}>
        <AddObjectButton />
      </Profiler>
    </Provider>,
  );
  onRender.mockClear();

  act(() => {
    store.dispatch(
      actions.setProperties({
        id: item.id,
        type: item.type,
        properties: { value: { ...item.properties.value, rhs: "0.5" } },
      }),
    );
  });

  expect(onRender).not.toHaveBeenCalled();
});
