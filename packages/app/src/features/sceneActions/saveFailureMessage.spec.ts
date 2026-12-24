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

/** A 422 that refuses the math of each `[index into items, property]`. */
const refusal = (...fields: [number, string][]) =>
  new ApiError(
    422,
    {
      detail: fields.map(([index, property]) => ({
        type: "math_grammar",
        loc: [
          "body",
          "payload",
          "items",
          index,
          "TYPE",
          "properties",
          property,
        ],
      })),
    },
    new Response(),
  );

describe("saveFailureMessage", () => {
  test("names the refused field by its label in the editor", () => {
    expect(saveFailureMessage(refusal([1, "opacity"]), items)).toBe(
      "Couldn’t save. The math for Opacity in “Wind” has an error. Fix it, then save again.",
    );
  });

  test("names the first of several refused fields", () => {
    const error = refusal([0, "coords"], [1, "opacity"]);
    expect(saveFailureMessage(error, items)).toBe(
      "Couldn’t save. The math for Coordinates in “Apex” has an error, and other fields do too. Fix them, then save again.",
    );
  });

  test("names an item without a description by its type", () => {
    const unnamed = [makeItem(MIT.Point, { description: "" })];
    expect(saveFailureMessage(refusal([0, "coords"]), unnamed)).toBe(
      "Couldn’t save. The math for Coordinates in “Point” has an error. Fix it, then save again.",
    );
  });

  test("words a refused share as one", () => {
    const message = saveFailureMessage(refusal([1, "opacity"]), items, {
      action: "share",
    });
    expect(message).toBe(
      "Couldn’t share. The math for Opacity in “Wind” has an error. Fix it, then share again.",
    );
  });

  test("is the usual message for any other failure, or the one given", () => {
    const error = new ApiError(500, { detail: "boom" }, new Response());
    expect(saveFailureMessage(error, items)).toBe(failureMessage(error));
    const otherwise = "Try again.";
    expect(saveFailureMessage(error, items, { otherwise })).toBe(otherwise);
  });
});
