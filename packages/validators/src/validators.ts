import * as yup from "yup";
import { aggregate } from "@math3d/utils";
import type { TupleOf } from "@math3d/utils";
import { isComplex } from "@math3d/mathjs-utils";
import type { Validator } from "./interfaces";
import { recordThrow, recordWrongShape, trackSamples } from "./sampleFaults";
import type { Samples } from "./sampleFaults";

const firstArg = <A, C>(f: (a: A) => C) => {
  return (x: A) => f(x);
};

/**
 * Allow all values as boolean, but coerce them.
 */
const boolean = (x: unknown) => !!x;

const num = yup.number().strict().required();
const array = yup.array().strict().required();

type Dim = 1 | 2 | 3 | 4;

type RealVectors = {
  1: [number];
  2: [number, number];
  3: [number, number, number];
  4: [number, number, number, number];
};

export const real = num;

export const complex = yup.mixed().test({
  test: isComplex,
  message: "Expected a complex number",
});
const positive = real.positive();
const nonnegative = real.test({
  test: (x) => x >= 0,
  message: "Expected a nonnegative number.",
  name: "nonnegative",
});
const nonzero = real.test({
  test: (x) => x !== 0,
  message: "Expected a nonzero number.",
  name: "nonzero",
});

const realVectors = {
  1: yup.tuple([num]).strict().required(),
  2: yup.tuple([num, num]).strict().required(),
  3: yup.tuple([num, num, num]).strict().required(),
  4: yup.tuple([num, num, num, num]).strict().required(),
};

type RealFuncs = {
  1: {
    1: (x: number) => number;
    2: (x: number) => RealVectors[2];
    3: (x: number) => RealVectors[3];
    4: (x: number) => RealVectors[4];
  };
  2: {
    1: (x: number, y: number) => number;
    2: (x: number, y: number) => RealVectors[2];
    3: (x: number, y: number) => RealVectors[3];
    4: (x: number, y: number) => RealVectors[4];
  };
  3: {
    1: (x: number, y: number, z: number) => number;
    2: (x: number, y: number, z: number) => RealVectors[2];
    3: (x: number, y: number, z: number) => RealVectors[3];
    4: (x: number, y: number, z: number) => RealVectors[4];
  };
  4: {
    1: (w: number, x: number, y: number, z: number) => number;
    2: (w: number, x: number, y: number, z: number) => RealVectors[2];
    3: (w: number, x: number, y: number, z: number) => RealVectors[3];
    4: (w: number, x: number, y: number, z: number) => RealVectors[4];
  };
  5: {
    1: (w: number, x: number, y: number, z: number) => number;
    2: (w: number, x: number, y: number, z: number) => RealVectors[2];
    3: (w: number, x: number, y: number, z: number) => RealVectors[3];
    4: (w: number, x: number, y: number, z: number) => RealVectors[4];
  };
};

/**
 * In a function's output, NaN stands for "undefined here", even where a
 * vector is expected.
 */
const isUndefinedNumber = (value: unknown) =>
  typeof value === "number" && Number.isNaN(value);

const undefinedOutput = (toDim: Dim) =>
  toDim === 1 ? NaN : Array(toDim).fill(NaN);

/**
 * An output as graphs read it: `Number` of it, or of each entry of a vector.
 * So true is 1, a column's `[2]` is 2, a complex number is its real part when
 * its imaginary part is 0, and `[1, 2]` or any other complex number is NaN.
 */
const coerceOutput = (out: unknown): unknown =>
  Array.isArray(out) ? out.map(Number) : Number(out);

const isScalar = (value: unknown) =>
  typeof value === "number" || typeof value === "boolean" || isComplex(value);

const describeOutput = (out: unknown): string => {
  if (Array.isArray(out)) {
    return `a vector with ${out.length} component${out.length === 1 ? "" : "s"}`;
  }
  if (isScalar(out)) return "a number";
  return typeof out === "function" ? "a function" : String(out);
};

const shapeError = (out: unknown, toDim: Dim) =>
  new Error(
    `Expected ${
      toDim === 1 ? "a number" : `a vector with ${toDim} components`
    }, got ${describeOutput(out)}`,
  );

/** A scalar, or a column vector's one-entry row. */
const isScalarComponent = (raw: unknown) =>
  isScalar(Array.isArray(raw) && raw.length === 1 ? raw[0] : raw);

/**
 * The index of the first component that is NaN from coercing something that
 * isn't a number, or -1.
 */
const faultyComponent = (raw: unknown[], out: number[]) => {
  for (let i = 0; i < out.length; i += 1) {
    if (Number.isNaN(out[i]) && !isScalarComponent(raw[i])) return i;
  }
  return -1;
};

/**
 * `f`, safe to sample: NaN (or a NaN vector) wherever `f` gives the wrong
 * shape, so a bad sample is a gap, not a scene that fails to draw. Once `f`
 * throws it isn't called again until `resetSampleFault`: a throw costs
 * hundreds of times what a sample does. The function's fault is the
 * sample where it threw, or else the first with the wrong shape.
 */
const toSafeFunction = (
  f: (...args: unknown[]) => unknown,
  toDim: Dim,
): ((...args: unknown[]) => unknown) => {
  const samples: Samples = { stopped: false };
  const ff = (...args: unknown[]) => {
    if (samples.stopped) return undefinedOutput(toDim);
    let raw: unknown;
    let out: unknown;
    try {
      raw = f(...args);
      out = coerceOutput(raw);
    } catch (error) {
      recordThrow(
        samples,
        args,
        error instanceof Error ? error : new Error(String(error)),
      );
      return undefinedOutput(toDim);
    }
    if (toDim === 1) {
      // NaN from a complex output means "undefined here"; NaN from coercing
      // anything else that isn't a number, such as a function, is a fault.
      if (typeof out === "number" && (isScalar(raw) || !Number.isNaN(out))) {
        return out;
      }
    } else if (Array.isArray(raw) && raw.length === toDim) {
      const components = out as number[];
      const i = faultyComponent(raw, components);
      if (i < 0) return components;
      recordWrongShape(
        samples,
        args,
        () =>
          new Error(
            `Expected a number as component ${i + 1}, got ${describeOutput(raw[i])}`,
          ),
      );
      return undefinedOutput(toDim);
    } else if (isUndefinedNumber(raw)) {
      return undefinedOutput(toDim);
    }
    recordWrongShape(samples, args, () => shapeError(raw, toDim));
    return undefinedOutput(toDim);
  };
  trackSamples(ff, samples);
  return Object.defineProperty(ff, "length", { value: f.length });
};

/**
 * Checks that a value is a function of `fromDim` inputs. What it returns is
 * known only where it is sampled: see `toSafeFunction`.
 */
const realFunc =
  <M extends Dim | 5, N extends Dim>(fromDim: M, toDim: N) =>
  (f: unknown) => {
    if (typeof f !== "function" || f.length !== fromDim) {
      throw new Error(
        `Expected a function of ${fromDim} input${fromDim === 1 ? "" : "s"}`,
      );
    }
    return toSafeFunction(
      f as (...args: unknown[]) => unknown,
      toDim,
    ) as RealFuncs[M][N];
  };

const realFuncValidators = {
  1: {
    1: realFunc(1, 1),
    2: realFunc(1, 2),
    3: realFunc(1, 3),
    4: realFunc(1, 4),
  },
  2: {
    1: realFunc(2, 1),
    2: realFunc(2, 2),
    3: realFunc(2, 3),
    4: realFunc(2, 4),
  },
  3: {
    1: realFunc(3, 1),
    2: realFunc(3, 2),
    3: realFunc(3, 3),
    4: realFunc(3, 4),
  },
  4: {
    1: realFunc(4, 1),
    2: realFunc(4, 2),
    3: realFunc(4, 3),
    4: realFunc(4, 4),
  },
  5: {
    1: realFunc(5, 1),
  },
};

// A column vector such as [1;2;3] evaluates to [[1],[2],[3]].
const flattenColumn = (value: unknown) =>
  Array.isArray(value) &&
  value.every(
    (row: unknown): row is [unknown] => Array.isArray(row) && row.length === 1,
  )
    ? value.map((row) => row[0])
    : value;

const realVec =
  <N extends Dim>(n: N) =>
  (value: unknown) =>
    realVectors[n].validateSync(flattenColumn(value)) as RealVectors[N];

const realVecValidators = {
  1: realVec(1),
  2: realVec(2),
  3: realVec(3),
  4: realVec(4),
};

function arrayOf<T, N extends number>(
  itemValidator: Validator<T>,
  n: N,
): Validator<TupleOf<T, N>>;
function arrayOf<T>(itemValidator: Validator<T>): Validator<T[]>;
function arrayOf<T, N extends number>(itemValidator: Validator<T>, n?: N) {
  return (value: unknown) => {
    if (!Array.isArray(value)) {
      throw new Error(`Expected an array, received a ${typeof value}`);
    }
    if (n !== undefined && value.length !== n) {
      throw new Error(
        `Expected an array of length ${n}, received ${value.length}`,
      );
    }
    return aggregate(value, itemValidator);
  };
}

const oneOrMany: <T>(itemValidator: Validator<T>) => Validator<T[]> =
  (itemValidator) => (value) => {
    try {
      return [itemValidator(value)];
    } catch (err) {
      try {
        return arrayOf(itemValidator)(value);
      } catch {
        /** pass */
      }
      throw err;
    }
  };

export const schemas = {
  real,
};

export const validators = {
  real: firstArg(real.validateSync.bind(real)),
  nonnegative: firstArg(positive.validateSync.bind(nonnegative)),
  positive: firstArg(positive.validateSync.bind(positive)),
  nonzero: firstArg(nonzero.validateSync.bind(nonzero)),
  array: firstArg(array.validateSync.bind(array)),
  realFunc: realFuncValidators,
  realVec: realVecValidators,
  boolean,
  arrayOf,
  oneOrMany,
};
