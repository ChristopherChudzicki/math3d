import {
  MathItem,
  MathItemType as MIT,
  mathItemConfigs,
} from "@math3d/mathitem-configs";
import { assertInstanceOf, renderTestApp, screen, user } from "@/test_util";
import { seedDb, makeItem } from "@math3d/mock-api";
import { itemEntries } from "@/test_util/mathItems";

const config = mathItemConfigs[MIT.ImplicitSurface];

const getParamNameInputs = (): HTMLTextAreaElement[] => {
  const zeroth = screen.getByLabelText("Name for 1st parameter");
  const first = screen.getByLabelText("Name for 2nd parameter");
  const second = screen.getByLabelText("Name for 3rd parameter");
  assertInstanceOf(zeroth, HTMLTextAreaElement);
  assertInstanceOf(first, HTMLTextAreaElement);
  assertInstanceOf(second, HTMLTextAreaElement);
  return [zeroth, first, second];
};

test("Updating parameter names updates the lhs and rhs appropriately", async () => {
  const lhs = {
    initial: {
      type: "function" as const,
      params: ["x", "y", "z"],
      rhs: "x+y+z",
    },
    final: {
      type: "function" as const,
      params: ["a1", "y", "z"],
      rhs: "x+y+z",
    },
  };
  const rhs = {
    initial: {
      type: "function" as const,
      params: ["x", "y", "z"],
      rhs: String.raw`x\cdot y\cdot z`,
    },
    final: {
      type: "function" as const,
      params: ["a1", "y", "z"],
      rhs: String.raw`x\cdot y\cdot z`,
    },
  };
  const item = makeItem(MIT.ImplicitSurface, {
    lhs: lhs.initial,
    rhs: rhs.initial,
  });
  const scene = await seedDb.withSceneFromItems([item]);
  const { store } = await renderTestApp(`/${scene.key}`);
  await screen.findByLabelText("Name for 1st parameter");
  const mathScope = store.mathScope.get();
  const [paramInput] = getParamNameInputs();
  await user.clear(paramInput);
  await user.click(paramInput);
  await user.paste("a1");
  expect(itemEntries(mathScope.errors).size).toBe(2);
  const newItem = store.getState().scene.items[
    item.id
  ] as MathItem<MIT.ImplicitSurface>;
  expect(newItem.properties.rhs).toEqual(rhs.final);
  expect(newItem.properties.lhs).toEqual(lhs.final);
});

test("a parameter's name drops a $", async () => {
  const item = makeItem(MIT.ImplicitSurface);
  const scene = await seedDb.withSceneFromItems([item]);
  const { store } = await renderTestApp(`/${scene.key}`);
  await screen.findByLabelText("Name for 1st parameter");
  const [paramInput] = getParamNameInputs();
  await user.clear(paramInput);
  await user.click(paramInput);
  await user.paste("\\$a");
  const newItem = store.getState().scene.items[
    item.id
  ] as MathItem<MIT.ImplicitSurface>;
  expect(newItem.properties.lhs.params[0]).toBe("a");
});

test.each([{ name: "lhs" as const }, { name: "rhs" as const }])(
  "Updating parameter names updates the lhs and rhs appropriately",
  async ({ name }) => {
    const initial = {
      type: "function" as const,
      params: ["x", "y", "z"],
      rhs: "x+y+z",
    };
    const initialDisplay = "x+y+z";
    const final = {
      type: "function" as const,
      params: ["x", "y", "z"],
      rhs: "x+y+z^2",
    };
    const finalDisplay = "x+y+z^2";

    const item = makeItem(MIT.ImplicitSurface, {
      [name]: initial,
    });
    const scene = await seedDb.withSceneFromItems([item]);
    const { store } = await renderTestApp(`/${scene.key}`);

    const input = (await screen.findByLabelText(
      config.properties[name].label,
    )) as HTMLInputElement;
    expect(input.value).toBe(initialDisplay);
    await user.clear(input);
    await user.click(input);
    await user.paste(finalDisplay);
    expect(input.value).toBe(finalDisplay);

    const newItem = store.getState().scene.items[
      item.id
    ] as MathItem<MIT.ImplicitSurface>;
    expect(newItem.properties[name]).toEqual(final);
  },
);
