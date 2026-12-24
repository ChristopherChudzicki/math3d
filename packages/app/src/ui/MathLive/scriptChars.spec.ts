import { expect, test } from "vitest";
import mountRealMathfield from "@/test_util/realMathfield";
import { writeScripts } from "./scriptChars";

test("every character MathLive writes as a superscript is written as that script", () => {
  const field = mountRealMathfield();
  /** The field after `text` is inserted after an "x", without its braces. */
  const afterX = (text: string) => {
    field.setValue("x");
    field.position = field.lastOffset;
    field.insert(text);
    return field.getValue("latex-unstyled").replace(/[{}]/g, "");
  };
  // Unicode's block of them, and the three in Latin-1.
  const block = Array.from({ length: 0x20 }, (_, i) =>
    String.fromCodePoint(0x2070 + i),
  );
  const scripts = [..."¹²³", ...block].filter((char) =>
    afterX(char).startsWith("x^"),
  );
  expect(scripts).toEqual(expect.arrayContaining([..."²⁻ⁿ"]));
  expect(scripts.map((char) => afterX(writeScripts(char)))).toEqual(
    scripts.map(afterX),
  );
  expect(scripts.filter((char) => writeScripts(char) === char)).toEqual([]);
});
