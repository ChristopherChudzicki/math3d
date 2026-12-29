import React, { useState } from "react";
import { expect, test, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { MathfieldElement } from "mathlive";
import { countGrammarBreach } from "./countGrammarBreach";
import MathField from "./MathField";

vi.unmock("@/ui/MathLive/MathField");
vi.mock("./countGrammarBreach");
vi.mock("mathlive", async () => {
  const mount = (await import("@/test_util/realMathfield")).default;
  return {
    MathfieldElement: mount().constructor,
    convertLatexToSpeakableText: (latex: string) => latex,
  };
});

/** A field whose value the app holds, as a widget's is. */
const Controlled = ({
  loaded,
  onReport,
}: {
  loaded: string;
  onReport: (value: string) => void;
}) => {
  const [value, setValue] = useState(loaded);
  return (
    <MathField
      aria-label="Expression"
      value={value}
      onChange={(e) => {
        onReport(e.currentTarget.value);
        setValue(e.currentTarget.value);
      }}
    />
  );
};

/** The field, and the values it reports to the app. */
const mount = (loaded: string) => {
  const reported: string[] = [];
  render(
    <Controlled loaded={loaded} onReport={(value) => reported.push(value)} />,
  );
  const field = screen.getByLabelText<MathfieldElement>("Expression");
  return { field, reported };
};

/** Lets MathLive report the last edit, from its timer. */
const reports = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve);
      }),
  );

/** Runs `edit`, then waits for its report. */
const after = async (edit: () => void) => {
  act(edit);
  await reports();
};

const typeAtEnd = (field: MathfieldElement, text: string) => {
  field.executeCommand("moveToMathfieldEnd");
  field.insert(text);
};

test("undo back to a loaded value that MathLive spells another way reaches the app", async () => {
  const { field, reported } = mount("a + b");
  await after(() => typeAtEnd(field, "y"));
  expect(reported.at(-1)).toBe("a+by");

  await after(() => field.executeCommand("undo"));
  expect(field.value).toBe("a + b");
  expect(reported.at(-1)).toBe("a + b");
});

// Set again in MathLive's spelling, it would lose its colour.
test("an edit to loaded text outside the grammar leaves the rest as it was", async () => {
  const { field, reported } = mount(String.raw`\textcolor{red}{x}+é`);
  await after(() => typeAtEnd(field, "y"));
  expect(reported.at(-1)).toBe(String.raw`\textcolor{red}{x}+éy`);
});

// MathLive spells it another way, `\frac12*ty`, but not inside the grammar.
test("undo after clearing a field brings back text outside the grammar", async () => {
  const loaded = String.raw`\frac{1}{2}*t`;
  const { field, reported } = mount(loaded);
  await after(() => typeAtEnd(field, "y"));
  await after(() => {
    field.executeCommand("selectAll");
    field.executeCommand("deleteBackward");
  });
  expect(reported.at(-1)).toBe("");

  await after(() => field.executeCommand("undo"));
  expect(field.value).toBe(`${loaded}y`);
  expect(reported.at(-1)).toBe(`${loaded}y`);
});

test("an edit the field refuses is counted", () => {
  const { field } = mount("k");
  vi.mocked(countGrammarBreach).mockClear();
  act(() => {
    field.insert("é");
    // Blur checks the edit at once, and shows no notice to clean up.
    field.dispatchEvent(new FocusEvent("blur"));
  });
  expect(countGrammarBreach).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ edit: "insert", character: "é" }),
  );
});
