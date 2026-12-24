import React from "react";
import { expect, test, vi } from "vitest";
import { Provider } from "react-redux";
import { act, render, screen } from "@testing-library/react";
import { countGrammarBreach } from "@/services/sentry";
import { getStore } from "@/store/store";
import type { MathfieldElement } from "@/ui/MathLive";
import MathAssignment from "./MathAssignment";
import MathBoolean from "./MathBoolean";
import MathValue from "./MathValue";

vi.mock("@/services/sentry");
vi.unmock("@/ui/MathLive/MathField");
vi.mock("mathlive", async () => {
  const mount = (await import("@/test_util/realMathfield")).default;
  return { MathfieldElement: mount().constructor };
});

const props = { name: "expr", label: "Expression", onChange: () => {} };

test.each([
  {
    widget: "MathValue",
    element: <MathValue {...props} value="k" />,
    labels: ["Expression"],
  },
  {
    widget: "MathBoolean",
    element: <MathBoolean {...props} itemId="1" value="k" />,
    labels: ["Math Expression for: Expression"],
  },
  {
    widget: "MathAssignment",
    element: (
      <MathAssignment
        {...props}
        value={{ type: "assignment", lhs: "k", rhs: "k" }}
      />
    ),
    labels: ["Expression (left-hand side)", "Expression (right-hand side)"],
  },
])(
  "each field of a $widget counts its refused edits",
  ({ element, labels }) => {
    render(<Provider store={getStore()}>{element}</Provider>);
    labels.forEach((label) => {
      vi.mocked(countGrammarBreach).mockClear();
      const field = screen.getByLabelText<MathfieldElement>(label);
      act(() => {
        field.insert("é");
        // Blur checks the edit at once, and shows no notice to clean up.
        field.dispatchEvent(new FocusEvent("blur"));
      });
      expect(countGrammarBreach).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ edit: "insert", character: "é" }),
      );
    });
  },
);
