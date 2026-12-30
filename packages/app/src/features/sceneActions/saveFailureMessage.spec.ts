import { describe, expect, test } from "vitest";
import { ApiError } from "@math3d/api";
import { makeItem } from "@math3d/mock-api";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { failureMessage } from "@/util/failureCopy";
import saveFailureMessage from "./saveFailureMessage";

const items = [
  makeItem(MIT.Point, { description: "Apex" }),
  makeItem(MIT.Vector, { description: "Wind" }),
];

/** A 422 that refuses the math at each `[index into items, property, …]`. */
const refusal = (...fields: [number, ...(string | number)[]][]) =>
  new ApiError(
    422,
    {
      detail: fields.map(([index, ...path]) => ({
        type: "math_grammar",
        loc: ["body", "payload", "items", index, "TYPE", "properties", ...path],
      })),
    },
    new Response(),
  );

describe("saveFailureMessage", () => {
  test("names the refused field by its label in the editor", () => {
    expect(saveFailureMessage(refusal([1, "opacity"]), items, {})).toBe(
      "Couldn’t save. The math for Opacity in “Wind” has a critical error. Fix it, then save again.",
    );
  });

  test("names the first of several refused fields", () => {
    const error = refusal([0, "coords"], [1, "opacity"]);
    expect(saveFailureMessage(error, items, {})).toBe(
      "Couldn’t save. The math for Coordinates in “Apex” has a critical error, and other fields do too. Fix them, then save again.",
    );
  });

  test("counts a parameter name once, though each function of its item has it", () => {
    const parameter: [number, ...(string | number)[]][] = [
      [0, "expr", "params", 0],
      [0, "domain", "items", 1, "params", 0],
      [0, "colorExpr", "params", 0],
    ];
    expect(saveFailureMessage(refusal(...parameter), items, {})).toBe(
      "Couldn’t save. A parameter name in “Apex” has a critical error. Fix it, then save again.",
    );
    const error = refusal(...parameter, [1, "components"]);
    expect(saveFailureMessage(error, items, {})).toBe(
      "Couldn’t save. A parameter name in “Apex” has a critical error, and other fields do too. Fix them, then save again.",
    );
  });

  test("names an item without a description by its type", () => {
    const unnamed = [makeItem(MIT.Point, { description: "" })];
    expect(saveFailureMessage(refusal([0, "coords"]), unnamed, {})).toBe(
      "Couldn’t save. The math for Coordinates in “Point” has a critical error. Fix it, then save again.",
    );
  });

  test("gives the number of an object that has one", () => {
    const [, wind] = items;
    const error = refusal([1, "opacity"]);
    expect(saveFailureMessage(error, items, { [wind.id]: 7 })).toBe(
      "Couldn’t save. The math for Opacity in object 7 (“Wind”) has a critical error. Fix it, then save again.",
    );
  });

  test("says which axis, also when it is renamed", () => {
    const axis = makeItem(MIT.Axis, { description: "Time", axis: "z" });
    expect(saveFailureMessage(refusal([0, "min"]), [axis], {})).toBe(
      "Couldn’t save. The math for Min in “Time z” has a critical error. Fix it, then save again.",
    );
  });

  test("is the usual message for any other failure, or the one given", () => {
    const error = new ApiError(500, { detail: "boom" }, new Response());
    expect(saveFailureMessage(error, items, {})).toBe(failureMessage(error));
    const otherwise = "Try again.";
    expect(saveFailureMessage(error, items, {}, { otherwise })).toBe(otherwise);
  });
});
