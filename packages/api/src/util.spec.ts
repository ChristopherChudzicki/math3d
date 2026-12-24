import { describe, expect, test } from "vitest";
import { ApiError, refusedMath } from "./util";

const refusal = (detail: unknown) =>
  new ApiError(422, { detail }, new Response());

describe("refusedMath", () => {
  test("names the item and property of each math text refused", () => {
    const error = refusal([
      {
        type: "math_grammar",
        loc: ["body", "payload", "items", 2, "POINT", "properties", "coords"],
      },
      {
        type: "missing",
        loc: ["body", "payload", "items", 3, "POINT", "properties", "size"],
      },
      {
        type: "non_ascii_math",
        loc: [
          ...["body", "payload", "items", 4, "VARIABLE"],
          ...["properties", "value", "rhs"],
        ],
      },
    ]);
    expect(refusedMath(error)).toEqual([
      { itemIndex: 2, property: "coords" },
      { itemIndex: 4, property: "value" },
    ]);
  });

  test.each([
    { name: "a refusal with no list", error: refusal("Unprocessable.") },
    { name: "an error that is no response", error: new Error("boom") },
  ])("finds none in $name", ({ error }) => {
    expect(refusedMath(error)).toEqual([]);
  });
});
