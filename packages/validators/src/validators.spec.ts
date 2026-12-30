import { expect, test, describe } from "vitest";
import * as mathjs from "mathjs";
import { faker } from "@faker-js/faker/locale/en";
import { validators } from "./validators";
import {
  onSampleFaultChange,
  resetSampleFault,
  sampleFault,
} from "./sampleFaults";

const expectFuncsEqual = (
  f1: (...args: number[]) => unknown,
  f2: (...args: number[]) => unknown,
) => {
  const sample = Array.from({ length: 10 }, () => faker.number.float());
  expect(f1(...sample)).toEqual(f2(...sample));
};

describe("realFunc", () => {
  const evaluate = (expr: string) => {
    const fOrig = mathjs.evaluate(expr);
    const f = (...args: unknown[]) => {
      const out = fOrig(...args);
      if (mathjs.isMatrix(out)) {
        return out.toArray();
      }
      return out;
    };
    return f;
  };
  test("requires the function to take the right number of inputs", () => {
    const f11 = (x: unknown) => evaluate("f(x)=x^2")(x);
    const v11 = validators.realFunc[1][1];
    expectFuncsEqual(v11(f11), f11);

    const f23 = (x: unknown, y: unknown) =>
      evaluate("f(x, y)=[y^x,y^3, x^y]")(x, y);
    const f33 = (x: unknown, y: unknown, z: unknown) =>
      evaluate("f(x, y, z)=[cos(x*y),sin(x*y),tan(x*y)]")(x, y, z);
    const v23 = validators.realFunc[2][3];
    expectFuncsEqual(v23(f23), f23);
    expect(() => v23(f33)).toThrow("Expected a function of 2 inputs");
  });

  test("does not call the function", () => {
    const f = (t: number): number[] => {
      throw new Error(`no value at ${t}`);
    };
    expect(() => validators.realFunc[1][3](f)).not.toThrow();
  });

  test("Non-real outputs converted to NaN", () => {
    const f = (x: unknown, y: unknown) => evaluate("f(x, y)=sqrt(x - y)")(x, y);
    const v = validators.realFunc[2][1](f);
    expect(v(5, 1)).toEqual(2);
    expect(v(1, 2)).toEqual(NaN);
  });
});

test("nonzero accepts a negative number and rejects zero", () => {
  expect(validators.nonzero(-2)).toBe(-2);
  expect(() => validators.nonzero(0)).toThrow("Expected a nonzero number.");
});

describe("realVec", () => {
  test("accepts a column vector as the same vector", () => {
    expect(validators.realVec[3]([[1], [2], [3]])).toEqual([1, 2, 3]);
  });

  test("leaves a list of 3D points as separate points", () => {
    const points = [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ];
    expect(validators.oneOrMany(validators.realVec[3])(points)).toEqual(points);
  });
});

describe("NaN where a vector is expected", () => {
  const halfNaN = (t: number) => (t < 0.5 ? NaN : [t, 0, 0]);

  test("the validated function returns a NaN vector", () => {
    const f = validators.realFunc[1][3](halfNaN);
    expect(f(0.1)).toEqual([NaN, NaN, NaN]);
    expect(f(0.9)).toEqual([0.9, 0, 0]);
  });

  test("a single vector value can't be NaN", () => {
    expect(() => validators.realVec[3](NaN)).toThrow();
  });
});

describe("a validated function's output", () => {
  test("is 1 or 0 for true or false", () => {
    const f = (x: number, y: number) => y >= 0;
    const g = validators.realFunc[2][1](f);
    expect([g(0, 1), g(0, -1)]).toEqual([1, 0]);
  });

  test("has 1 or 0 for a true or false vector component", () => {
    const f = (t: number) => [t, t > 0, 0];
    expect(validators.realFunc[1][3](f)(0.5)).toEqual([0.5, 1, 0]);
  });

  test("is a vector for a column vector, with no fault", () => {
    const f = validators.realFunc[1][3]((t: number) => [[t], [t], [t]]);
    expect(f(0.5)).toEqual([0.5, 0.5, 0.5]);
    expect(sampleFault(f)).toBeUndefined();
  });
});

describe("a validated function at a bad sample", () => {
  const throwsPast20 = (t: number) => {
    if (t > 20) throw new Error(`out of range at ${t}`);
    return [t, 0, 0];
  };

  test("gives a NaN vector and records the fault where the function throws", () => {
    const f = validators.realFunc[1][3](throwsPast20);
    expect(f(30)).toEqual([NaN, NaN, NaN]);
    expect(sampleFault(f)).toEqual({
      args: [30],
      error: new Error("out of range at 30"),
    });
  });

  test("gives NaN where a real-valued function throws", () => {
    const f = (x: number, y: number) => {
      if (x > 20) throw new Error("out of range");
      return x + y;
    };
    expect(validators.realFunc[2][1](f)(30, 0)).toBeNaN();
  });

  test.each([
    {
      title: "a number where a vector is expected",
      validate: validators.realFunc[1][3],
      output: 1,
      value: [NaN, NaN, NaN],
      message: "Expected a vector with 3 components, got a number",
    },
    {
      title: "an infinite number where a vector is expected",
      validate: validators.realFunc[1][3],
      output: Infinity,
      value: [NaN, NaN, NaN],
      message: "Expected a vector with 3 components, got a number",
    },
    {
      title: "a complex number where a vector is expected",
      validate: validators.realFunc[1][3],
      output: mathjs.complex(1, 1),
      value: [NaN, NaN, NaN],
      message: "Expected a vector with 3 components, got a number",
    },
    {
      title: "a vector of the wrong length",
      validate: validators.realFunc[1][3],
      output: [1, 2],
      value: [NaN, NaN, NaN],
      message:
        "Expected a vector with 3 components, got a vector with 2 components",
    },
    {
      title: "a vector with a component that isn't a number",
      validate: validators.realFunc[1][3],
      output: [1, Math.sin, 3],
      value: [NaN, NaN, NaN],
      message: "Expected a number as component 2, got a function",
    },
    {
      title: "a vector where a number is expected",
      validate: validators.realFunc[1][1],
      output: [1],
      value: NaN,
      message: "Expected a number, got a vector with 1 component",
    },
    {
      title: "a function where a number is expected",
      validate: validators.realFunc[1][1],
      output: Math.sin,
      value: NaN,
      message: "Expected a number, got a function",
    },
  ])("records $title", ({ validate, output, value, message }) => {
    const f = validate((t: number) => (t === 20 ? output : NaN) as never);
    expect(f(20)).toEqual(value);
    expect(sampleFault(f)).toEqual({ args: [20], error: new Error(message) });
  });

  test("records nothing where the output is undefined", () => {
    const vector = validators.realFunc[1][3]((t: number) => (t * NaN) as never);
    const number = validators.realFunc[1][1](
      (t: number) => mathjs.sqrt(t) as number,
    );
    // Here in a column vector, whose components are one-entry rows.
    const component = validators.realFunc[1][3](
      (t: number) => [[t * NaN], [1], [2]] as never,
    );
    vector(1);
    number(-1);
    component(1);
    expect(sampleFault(vector)).toBeUndefined();
    expect(sampleFault(number)).toBeUndefined();
    expect(sampleFault(component)).toBeUndefined();
  });

  test("keeps the first wrong shape until reset", () => {
    const f = validators.realFunc[1][3]((t: number) => [t] as never);
    f(30);
    f(40);
    expect(sampleFault(f)?.args).toEqual([30]);
    resetSampleFault(f);
    expect(sampleFault(f)).toBeUndefined();
    f(40);
    expect(sampleFault(f)?.args).toEqual([40]);
  });

  describe("after a throw", () => {
    const setup = () => {
      const calls: number[] = [];
      const f = validators.realFunc[1][3]((t: number) => {
        calls.push(t);
        return throwsPast20(t);
      });
      f(30);
      return { f, calls };
    };

    test("gives NaN without calling the function again", () => {
      const { f, calls } = setup();
      expect(f(1)).toEqual([NaN, NaN, NaN]);
      expect(calls).toEqual([30]);
    });

    test("calls the function again once reset", () => {
      const { f } = setup();
      resetSampleFault(f);
      expect(f(1)).toEqual([1, 0, 0]);
    });
  });

  test("records a throw in place of an earlier wrong shape", () => {
    const f = validators.realFunc[1][3]((t: number) =>
      t < 0 ? (1 as never) : throwsPast20(t),
    );
    f(-1);
    f(30);
    expect(sampleFault(f)).toEqual({
      args: [30],
      error: new Error("out of range at 30"),
    });
  });

  test("goes on calling the function after a wrong shape", () => {
    const f = validators.realFunc[1][3](
      (t: number) => (t > 20 ? 1 : [t, 0, 0]) as never,
    );
    f(30);
    expect(f(1)).toEqual([1, 0, 0]);
  });

  test("tells listeners later, once for changes made together, until they leave", async () => {
    const f = validators.realFunc[1][3](throwsPast20);
    let changes = 0;
    const leave = onSampleFaultChange(() => {
      changes += 1;
    });
    f(30);
    // Not as it happens: that may be while React renders.
    expect(changes).toBe(0);
    await Promise.resolve();
    expect(changes).toBe(1);

    resetSampleFault(f);
    f(30);
    await Promise.resolve();
    expect(changes).toBe(2);

    // Nothing to reset: nothing changed.
    resetSampleFault(validators.realFunc[1][3](throwsPast20));
    await Promise.resolve();
    expect(changes).toBe(2);

    leave();
    resetSampleFault(f);
    await Promise.resolve();
    expect(changes).toBe(2);
  });
});
