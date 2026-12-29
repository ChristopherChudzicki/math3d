import { vi } from "vitest";
import { SceneBuilder } from "@math3d/mock-api";
import { collectGraphicSpecs } from "@/test_util/renderGraphicSpec";

type Folder = ReturnType<SceneBuilder["folder"]>;

const nan = "\\left[0,\\frac{0}{0},0\\right]";
const point = (valid: boolean) => (valid ? "\\left[1,1,1\\right]" : nan);
const interval = (valid: boolean) =>
  valid ? "\\left[-1,1\\right]" : "\\left[-1,q\\right]";

const cases = [
  {
    name: "a point's coordinates",
    add: (f: Folder, id: string, valid: boolean) =>
      f.point({ coords: point(valid) }, id),
  },
  {
    name: "a line's coordinates",
    add: (f: Folder, id: string, valid: boolean) =>
      f.line(
        { coords: `\\left[${point(valid)},\\left[0,0,0\\right]\\right]` },
        id,
      ),
  },
  {
    name: "a vector's components",
    add: (f: Folder, id: string, valid: boolean) =>
      f.vector({ components: point(valid) }, id),
  },
  {
    name: "a surface's domain",
    add: (f: Folder, id: string, valid: boolean) =>
      f.parametricSurface(
        {
          domain: {
            type: "array",
            items: [
              {
                type: "function",
                params: ["v"],
                rhs: interval(valid),
              },
              {
                type: "function",
                params: ["u"],
                rhs: interval(true),
              },
            ],
          },
        },
        id,
      ),
  },
  {
    name: "a vector field's domain",
    add: (f: Folder, id: string, valid: boolean) =>
      f.vectorField(
        {
          domain: {
            type: "array",
            items: [interval(valid), interval(true), interval(true)].map(
              (expr) => ({ type: "expr" as const, expr }),
            ),
          },
        },
        id,
      ),
  },
];

test.each(cases)("a graphic draws nothing until $name evaluate", ({ add }) => {
  // Validation warns about the NaN coordinates.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const scene = new SceneBuilder();
  const folder = scene.folder();
  add(folder, "good", true);
  add(folder, "bad", false);

  const { good, bad } = collectGraphicSpecs(scene, ["good", "bad"]);

  expect(good).toBeTruthy();
  expect(bad ?? null).toBeNull();
});
