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
        type: "math_grammar",
        loc: [
          ...["body", "payload", "items", 4, "VARIABLE"],
          ...["properties", "value", "rhs"],
        ],
      },
      {
        type: "math_grammar",
        loc: [
          ...["body", "payload", "items", 5, "EXPLICIT_SURFACE"],
          ...["properties", "expr", "params", 0],
        ],
      },
    ]);
    expect(refusedMath(error)).toEqual([
      { itemIndex: 2, property: "coords", isParameter: false },
      { itemIndex: 4, property: "value", isParameter: false },
      { itemIndex: 5, property: "expr", isParameter: true },
    ]);
  });

  test.each([
    { name: "a refusal with no list", error: refusal("Unprocessable.") },
    { name: "an error that is no response", error: new Error("boom") },
  ])("finds none in $name", ({ error }) => {
    expect(refusedMath(error)).toEqual([]);
  });
});
