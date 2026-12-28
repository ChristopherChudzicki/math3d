import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import { test } from "@/fixtures/users";
import { collectPageErrors } from "@/utils/collectPageErrors";
import { descriptionsOf, textboxIn } from "@/utils/mathfield";
import { getByFieldLabel, getItemForm } from "@/utils/selectors";
import { coloredShare, expectThreeViewport } from "@/utils/threeViewport";

test("graphs with no value on part of their domain draw the rest and say where", async ({
  page,
  prepareScene,
}) => {
  const errors = collectPageErrors(page);
  const scene = new SceneBuilder();
  const folder = scene.folder();
  folder.variable(
    {
      value: {
        type: "assignment",
        lhs: String.raw`f\left(x\right)`,
        rhs: String.raw`\left[1,2\right]+\left[1,2,3\right]`,
      },
    },
    "f",
  );
  // The wrong shape for x > 0.
  folder.explicitSurface(
    {
      expr: {
        type: "function",
        params: ["x", "y"],
        rhs: String.raw`x>0?\left[1,2\right]:x+y`,
      },
    },
    "surface",
  );
  // Throws for t > 0.
  folder.parametricCurve(
    {
      expr: {
        type: "function",
        params: ["t"],
        rhs: String.raw`t>0?f\left(t\right):\left[t,t,t\right]`,
      },
    },
    "curve",
  );
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}?renderer=threejs`);
  await expectThreeViewport(page);

  expect(await coloredShare(page)).toBeGreaterThan(0.05);

  const surface = getByFieldLabel(
    getItemForm(page, { id: "surface" }),
    "Expression",
    { exact: true },
  );
  await expect(textboxIn(surface)).toHaveAttribute("aria-invalid", "true");
  await surface.focus();
  await expect
    .poll(() => descriptionsOf(textboxIn(surface)))
    .toEqual([
      expect.stringMatching(
        /^At .+ = \(.+\): Expected a number, got a vector with 2 components$/,
      ),
    ]);

  const curve = getByFieldLabel(
    getItemForm(page, { id: "curve" }),
    "Expression",
    { exact: true },
  );
  await curve.focus();
  await expect
    .poll(() => descriptionsOf(textboxIn(curve)))
    .toEqual([expect.stringMatching(/^At .+ = .+: Error evaluating .+: /)]);
  expect(errors).toEqual([]);
});
