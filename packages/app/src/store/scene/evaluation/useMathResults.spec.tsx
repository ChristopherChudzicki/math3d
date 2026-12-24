import { render } from "@testing-library/react";
import React, { createContext, useContext, useEffect, act } from "react";
import MathScope, { CyclicAssignmentError } from "@math3d/mathscope";
import { assertNotNil } from "@/util/predicates";
import { latexParser } from "@math3d/parser";
import { ClampedError } from "@math3d/mathitem-configs";

import { useMathErrors, useMathResults } from "./mathScope";

const TestMathContext = createContext(
  new MathScope({ parse: latexParser.parse }),
);

type Errors = Record<string, Error>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Results = Record<string, any>;

interface TestResultsProps {
  names: string[];
  prefix: string;
  onRender: (results: Results) => void;
}
const TestResults: React.FC<TestResultsProps> = ({
  names,
  prefix,
  onRender,
}) => {
  const mathScope = useContext(TestMathContext);
  const results = useMathResults(mathScope, prefix, names);
  useEffect(() => {
    onRender(results as Results);
  });
  return null;
};
interface TestErrorsProps {
  names: string[];
  prefix: string;
  onRender: (results: Errors) => void;
}
const TestErrors: React.FC<TestErrorsProps> = ({ names, prefix, onRender }) => {
  const mathScope = useContext(TestMathContext);
  const errors = useMathErrors(mathScope, prefix, names);
  useEffect(() => {
    onRender(errors as Errors);
  });
  return null;
};

const assignment = (lhs: string, rhs: string) => ({
  type: "assignment" as const,
  lhs,
  rhs,
});

describe("useMathResults and useMathErrors", () => {
  const setup = (prefix: string, names: string[]) => {
    // This is a false positive from eslint; eslint seems to think this is a component
    // eslint-disable-next-line react/jsx-no-constructed-context-values
    const mathScope = new MathScope({ parse: latexParser.parse });
    const resultsSlice: { current: Results | null } = { current: null };
    const errorsSlice: { current: Errors | null } = { current: null };
    const rerenders: { results: number; errors: number } = {
      results: 0,
      errors: 0,
    };
    render(
      <TestMathContext.Provider value={mathScope}>
        <TestResults
          prefix={prefix}
          names={names}
          onRender={(slice) => {
            rerenders.results += 1;
            resultsSlice.current = slice;
          }}
        />
        <TestErrors
          prefix={prefix}
          names={names}
          onRender={(slice) => {
            rerenders.errors += 1;
            errorsSlice.current = slice;
          }}
        />
      </TestMathContext.Provider>,
    );
    assertNotNil(resultsSlice.current);
    assertNotNil(errorsSlice.current);

    rerenders.errors = 0;
    rerenders.results = 0;

    return {
      rerenders,
      results: resultsSlice as { current: Results },
      errors: errorsSlice as { current: Errors },
      mathScope,
    };
  };

  test("useMathResults triggers re-renders when values change", async () => {
    const { results, mathScope } = setup("id1", ["a", "b", "c"]);

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-a", parseable: assignment("a", "1+2") },
      ]);
    });

    expect(results.current).toStrictEqual({ a: 3 });

    await act(() => {
      mathScope.setExpressions([{ id: "id1-b", parseable: "a^2" }]);
    });

    expect(results.current).toStrictEqual({ a: 3, b: 9 });
  });

  test("useMathResults keeps the last result while an expression errors", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { results, mathScope } = setup("id1", ["a"]);

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-a", parseable: assignment("a", "1+2") },
      ]);
    });
    await act(() => {
      mathScope.setExpressions([
        { id: "id1-a", parseable: assignment("a", "y^2") },
      ]);
    });

    expect(results.current).toStrictEqual({ a: 3 });
  });

  const atMost5 = (x: unknown) => {
    if (Number(x) > 5) throw new ClampedError("At most 5", 5);
    return x;
  };
  const setAtMost5 = (
    mathScope: ReturnType<typeof setup>["mathScope"],
    expr: string,
  ) =>
    act(() => {
      mathScope.setExpressions([
        { id: "id1-a", parseable: { type: "expr", expr, validate: atMost5 } },
      ]);
    });

  test("useMathResults gives a ClampedError's value, and keeps it through another error", async () => {
    const { results, mathScope } = setup("id1", ["a"]);

    await setAtMost5(mathScope, "y");
    // An error replacing an error touches only errors, not results.
    await setAtMost5(mathScope, "9");
    expect(results.current).toStrictEqual({ a: 5 });

    // The value last drawn, as for any other error.
    await setAtMost5(mathScope, "9^");
    expect(results.current).toStrictEqual({ a: 5 });
  });

  test("useMathResults does not re-render when a clamped value stays clamped", async () => {
    const { rerenders, mathScope } = setup("id1", ["a"]);

    await setAtMost5(mathScope, "9");
    const before = rerenders.results;
    await setAtMost5(mathScope, "10");

    expect(rerenders.results).toBe(before);
  });

  test("useMathErrors triggers re-renders when eval errors change", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { errors, mathScope } = setup("id1", ["x", "y", "z"]);

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-x", parseable: assignment("x", "y^2") },
      ]);
    });

    expect(errors.current).toStrictEqual({
      x: expect.objectContaining({
        message: "Undefined symbol y",
      }),
    });

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-y", parseable: assignment("y", "x^2") },
      ]);
    });

    expect(errors.current).toStrictEqual({
      x: expect.any(CyclicAssignmentError),
      y: expect.any(CyclicAssignmentError),
    });
  });

  test("useMathErrors triggers re-renders when parse errors change", async () => {
    const { errors, mathScope } = setup("id1", ["x"]);

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-x", parseable: assignment("x", "3^") },
      ]);
    });

    expect(errors.current).toStrictEqual({
      x: expect.any(Error),
    });

    await act(() => {
      mathScope.setExpressions([
        { id: "id1-x", parseable: assignment("x", "3^2") },
      ]);
    });

    expect(errors.current).toStrictEqual({});
  });
});
