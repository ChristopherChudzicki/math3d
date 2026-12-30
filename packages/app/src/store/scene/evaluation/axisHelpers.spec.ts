import { CyclicAssignmentError } from "@math3d/mathscope";
import { SceneBuilder } from "@math3d/mock-api";
import { loadIntoStore } from "@/test_util/storeWithScene";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { getStore } from "@/store/store";
import { actions } from "@/store/scene/state/scene.slice";
import { axisBoundName } from "./axisHelpers";

const assignment = (lhs: string, rhs: string) => ({
  type: "assignment" as const,
  lhs,
  rhs,
});

type Folder = ReturnType<SceneBuilder["folder"]>;

/**
 * A store whose scene holds variables `a = 2` (id "a") and `r = <rhs>`
 * (id "r"), plus whatever `addItems` adds, with the z axis from -5 to 5.
 */
const setup = (rhs: string, addItems: (folder: Folder) => void = () => {}) => {
  const scene = new SceneBuilder();
  scene.axis("z", { min: "-5", max: "5" });
  const folder = scene
    .folder()
    .variable({ value: assignment("a", "2") }, "a")
    .variable({ value: assignment("r", rhs) }, "r");
  addItems(folder);
  const store = getStore();
  loadIntoStore(store, scene);
  const scope = () => store.mathScope.get();
  const setAxisZ = (properties: { min?: string; max?: string }) =>
    store.dispatch(
      actions.setProperties({ id: "axis-z", type: MIT.Axis, properties }),
    );
  const setA = (value: string) =>
    store.dispatch(
      actions.setProperties({
        id: "a",
        type: MIT.Variable,
        properties: { value: assignment("a", value) },
      }),
    );
  return { store, scope, setAxisZ, setA };
};

test("rescale_z maps a value across the z axis's range", () => {
  const { scope } = setup(String.raw`\operatorname{rescale}_z\left(0\right)`);
  expect(scope().results.get("r-value")).toBe(0.5);
});

test("z_min is the z axis's lower bound", () => {
  const { scope } = setup("z_{\\operatorname{min}}");
  expect(scope().results.get("r-value")).toBe(-5);
});

test("rescale_z follows an axis bound that depends on a variable", () => {
  const { scope, setAxisZ, setA } = setup(
    String.raw`\operatorname{rescale}_z\left(4\right)`,
  );
  setAxisZ({ max: "a" });
  expect(scope().results.get("r-value")).toBeGreaterThan(1);
  setA("4");
  expect(scope().results.get("r-value")).toBe(1);
});

test.each([
  { max: "5+", failure: "doesn't parse" },
  { max: "q", failure: "doesn't evaluate" },
])("rescale_z is undefined while an axis bound $failure", ({ max }) => {
  const { scope, setAxisZ } = setup(
    String.raw`\operatorname{rescale}_z\left(0\right)`,
  );
  setAxisZ({ max });
  expect(scope().results.has("r-value")).toBe(false);
  expect(scope().errors.has("r-value")).toBe(true);
});

test("an axis bound defined through its own name is a cycle", () => {
  const { scope, setAxisZ } = setup("1");
  setAxisZ({ max: "z_{\\operatorname{max}}+1" });
  expect(scope().errors.get("axis-z-max")).toBeInstanceOf(
    CyclicAssignmentError,
  );
});

test("a user's x_min wins, while rescale_x still follows the axis", () => {
  const { scope } = setup(
    String.raw`\operatorname{rescale}_x\left(0\right)`,
    (folder) =>
      folder.variable(
        { value: assignment("x_{\\operatorname{min}}", "100") },
        "user",
      ),
  );
  expect(scope().evalScope.get("x_min")).toBe(100);
  expect(scope().results.get("r-value")).toBe(0.5);
  expect(scope().errors).toEqual(new Map());
});

test("a user's z_min ignores the axis until it is deleted", () => {
  const { store, scope, setAxisZ } = setup(
    "z_{\\operatorname{min}}",
    (folder) =>
      folder.variable(
        { value: assignment("z_{\\operatorname{min}}", "100") },
        "user",
      ),
  );
  setAxisZ({ min: "-1" });
  expect(scope().results.get("r-value")).toBe(100);
  store.dispatch(actions.remove({ id: "user" }));
  expect(scope().results.get("r-value")).toBe(-1);
});

test("no user text can read an axis bound by the name the axis defines", () => {
  const { scope } = setup(axisBoundName("z", "min"));
  expect(scope().errors.get("r-value")).toMatchObject({
    rhs: { message: expect.stringMatching(/can't start with "\$"/) },
  });
});

test("an axis bound's own field is user text", () => {
  const { scope, setAxisZ } = setup("1");
  setAxisZ({ min: axisBoundName("z", "max") });
  expect(scope().errors.get("axis-z-min")).toMatchObject({
    rhs: { message: expect.stringMatching(/can't start with "\$"/) },
  });
});

test.each([
  { add: (f: Folder) => f.explicitSurface({}, "s"), args: [0, 0, 2.5] },
  {
    add: (f: Folder) => f.explicitSurfacePolar({}, "s"),
    args: [0, 0, 2.5, 1, 0],
  },
  { add: (f: Folder) => f.parametricSurface({}, "s"), args: [0, 0, 2.5, 0, 0] },
])("a default color map colors by the point's height", ({ add, args }) => {
  const { scope } = setup("1", add);
  const color = scope().results.get("s-colorExpr");
  if (typeof color !== "function") throw new Error("expected a function");
  // z = 2.5 is 3/4 of the way up a z axis from -5 to 5.
  expect(color(...args)).toBe(0.75);
});
