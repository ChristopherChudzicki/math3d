import {
  create,
  factory,
  // normal trig
  sinDependencies,
  cosDependencies,
  tanDependencies,
  asinDependencies,
  acosDependencies,
  atanDependencies,
  secDependencies,
  cscDependencies,
  cotDependencies,
  asecDependencies,
  acscDependencies,
  acotDependencies,
  // hyperbolic trig
  sinhDependencies,
  coshDependencies,
  tanhDependencies,
  asinhDependencies,
  acoshDependencies,
  atanhDependencies,
  sechDependencies,
  cschDependencies,
  cothDependencies,
  asechDependencies,
  acschDependencies,
  acothDependencies,
  // exponential
  logDependencies,
  log10Dependencies,
  log2Dependencies,
  expDependencies,
  // algebraic
  squareDependencies,
  sqrtDependencies,
  cubeDependencies,
  cbrtDependencies,
  nthRootDependencies,
  // misc functions
  absDependencies,
  signDependencies,
  floorDependencies,
  ceilDependencies,
  modDependencies,
  argDependencies,
  lcmDependencies,
  // statistics
  minDependencies,
  maxDependencies,
  sumDependencies,
  meanDependencies,
  // operators
  addDependencies,
  subtractDependencies,
  multiplyDependencies,
  divideDependencies,
  powDependencies,
  unaryMinusDependencies,
  unaryPlusDependencies,
  orDependencies,
  andDependencies,
  notDependencies,
  unequalDependencies,
  // constants
  piDependencies,
  eDependencies,
  iDependencies,
  InfinityDependencies,
  tauDependencies,
  // parsing
  evaluateDependencies,
  simplifyDependencies,
  // objects
  matrixDependencies,
  complexDependencies,
  // vector functions
  crossDependencies,
  normDependencies,
  dotDependencies,
  dotMultiplyDependencies,
  traceDependencies,
  atan2Dependencies,
  // vectors
  indexDependencies,
  mapDependencies,
  onesDependencies,
  identityDependencies,
  indexTransformDependencies,
  rangeTransformDependencies,
  subsetTransformDependencies,
  mapTransformDependencies,
  columnTransformDependencies,
  concatTransformDependencies,
  minTransformDependencies,
  maxTransformDependencies,
  sumTransformDependencies,
  meanTransformDependencies,
  andTransformDependencies,
  orTransformDependencies,
} from "mathjs";
import type { Complex, MathType } from "mathjs";

import {
  createCurl,
  createDivergence,
  createTotalDerivative,
  createUnitB,
  createUnitN,
  createUnitT,
} from "./derivatives";

import customConstants from "./constants";
import type { Internals } from "./internals";
import { createUserMapTransform } from "./mapTransform";
import type { RawArgsTransform } from "./mapTransform";
import { realRootSign } from "./realRootSign";
import { nearlyRealAsReal, realOnly, realValues } from "./realValues";

const normalTrig = {
  sinDependencies,
  cosDependencies,
  tanDependencies,
  asinDependencies,
  acosDependencies,
  atanDependencies,
  atan2Dependencies,
  secDependencies,
  cscDependencies,
  cotDependencies,
  asecDependencies,
  acscDependencies,
  acotDependencies,
};

const hyperbolicTrig = {
  sinhDependencies,
  coshDependencies,
  tanhDependencies,
  asinhDependencies,
  acoshDependencies,
  atanhDependencies,
  sechDependencies,
  cschDependencies,
  cothDependencies,
  asechDependencies,
  acschDependencies,
  acothDependencies,
};

const exponential = {
  logDependencies,
  log10Dependencies,
  log2Dependencies,
  expDependencies,
};

const algebraic = {
  squareDependencies,
  sqrtDependencies,
  cubeDependencies,
  cbrtDependencies,
  nthRootDependencies,
};

const miscFuncs = {
  absDependencies,
  signDependencies,
  floorDependencies,
  ceilDependencies,
  modDependencies,
  argDependencies,
  lcmDependencies,
};

const statistics = {
  minDependencies,
  maxDependencies,
  sumDependencies,
  meanDependencies,
};

const operators = {
  addDependencies,
  subtractDependencies,
  multiplyDependencies,
  divideDependencies,
  powDependencies,
  unaryMinusDependencies,
  unaryPlusDependencies,
  orDependencies,
  andDependencies,
  notDependencies,
  unequalDependencies,
};

const constants = {
  piDependencies,
  eDependencies,
  iDependencies,
  InfinityDependencies,
  tauDependencies,
};

const vectorFunctions = {
  crossDependencies,
  normDependencies,
  dotDependencies,
  dotMultiplyDependencies,
  traceDependencies,
};

// Every function here must give the same result for the same arguments:
// `fastCompile` and `@math3d/batch-eval` compute a subexpression once and
// reuse it. Something like `random` would need both to skip it.
const mathjs = create({
  normalTrig,
  hyperbolicTrig,
  exponential,
  algebraic,
  miscFuncs,
  statistics,
  operators,
  constants,
  evaluateDependencies,
  matrixDependencies,
  complexDependencies,
  vectorFunctions,
  simplifyDependencies,
  // vectors, matrices
  indexDependencies,
  mapDependencies,
  onesDependencies,
  identityDependencies,
  // Expressions count from 1, as in full mathjs: a[1], a[end], index(1),
  // subset's out-of-range errors, map's callback index, and the dimension
  // arguments of column, concat, min, max, sum and mean. Ranges include
  // their end (1:3 is [1, 2, 3]). The JS API stays 0-based.
  // Keep these after the plain factories: expressions use whichever of f and
  // f.transform is imported last.
  indexTransformDependencies,
  rangeTransformDependencies,
  subsetTransformDependencies,
  mapTransformDependencies,
  // Other factories bring in column as a dependency.
  columnTransformDependencies,
  minTransformDependencies,
  maxTransformDependencies,
  sumTransformDependencies,
  meanTransformDependencies,
  // `and` and `or` evaluate their second side only when the first doesn't
  // decide the result, so `i <= 3 and v[i] > 0` is false, not an
  // "Index out of range" error, for i = 4 when v has three entries.
  andTransformDependencies,
  orTransformDependencies,
  // Last, because the `and` and `or` transforms bring in plain `concat`.
  concatTransformDependencies,
});

const step = (x: number) => (1 + Math.sign(x)) / 2;

mathjs.import({
  ln: mathjs.log,
  // mathjs 3's name for identity, which legacy math3d-react scenes call.
  eye: mathjs.identity,
  diff: createTotalDerivative,
  unitT: createUnitT,
  unitN: createUnitN,
  unitB: createUnitB,
  curl: createCurl,
  div: createDivergence,
  // The Heaviside step, ½ at 0. It refuses vectors, and a condition, which
  // as a number would give ½ where it is false.
  theta_H: mathjs.typed("theta_H", {
    number: step,
    Complex: (z: Complex) => step(realValues(z) as number),
    boolean: () => {
      throw new Error(
        "theta_H takes a number, not a condition. For a condition c, write c ? 1 : 0.",
      );
    },
  }),
});

/** mathjs's own pow. */
const principalPow = mathjs.pow;
const { nthRoot, mod: mathjsMod, atan2: mathjsAtan2 } = mathjs;
const { expression, typed } = mathjs as unknown as Internals;

/** The implementation typed function `f` runs for two numbers. */
const numbersImplementation = (f: unknown) => {
  const signature = typed.resolve(f, [0, 0]);
  if (!signature) throw new Error("The function doesn't take two numbers.");
  return signature.implementation;
};

type Comparison =
  "smaller" | "larger" | "smallerEq" | "largerEq" | "equal" | "unequal";

/**
 * In expressions, mathjs's comparison `name` applied to its operands after
 * `prepare`. A transform: mathjs's own `max` and `min` don't use it, so they
 * are wrapped separately below.
 */
const comparison = (name: Comparison, prepare: (x: unknown) => unknown) =>
  factory(
    name,
    ["typed", name],
    (deps: Record<string, unknown>) => {
      const compare = deps[name] as (a: unknown, b: unknown) => unknown;
      return mathjs.typed(name, {
        // mathjs's own, which fastCompile then calls without a dispatch.
        "number, number": numbersImplementation(compare),
        // Complex operands, vectors and the rest.
        "any, any": (x: unknown, y: unknown) => compare(prepare(x), prepare(y)),
      });
    },
    { isTransformFunction: true },
  );

mathjs.import([
  // A complex operand that isn't real is NaN, where mathjs throws "No
  // ordering relation": `sqrt(x) < 2` is false at x < 0.
  ...(["smaller", "larger", "smallerEq", "largerEq"] as const).map((name) =>
    comparison(name, realValues),
  ),
  // A nearly real complex operand is its real part: mathjs holds the
  // imaginary part to its own, tighter tolerance. One that isn't real stays
  // complex, so I == I.
  ...(["equal", "unequal"] as const).map((name) =>
    comparison(name, nearlyRealAsReal),
  ),
]);

// In [0, y) for y > 0 (in (y, 0] for y < 0). mathjs's number mod is
// x - y * floor(x / y) with a corrected floor that costs ~2.5 µs a call
// and can leave [0, y): its mod(0.3, 0.1) is -5.6e-17.
const numberMod = (x: number, y: number) => {
  if (y === 0) return x;
  // `%` is exact and takes x's sign; adding y can round to y itself.
  const r = x % y;
  const m = r !== 0 && r < 0 !== y < 0 ? r + y : r;
  return m === y ? 0 : m + 0;
};

// nthRoot, except that NaN replaces its throw for a negative number with no
// real root, and for a 0th root: x^(1/n) goes to Infinity on one side of
// n = 0 and to 0 on the other. A NaN index is NaN at x = 0 too, where
// nthRoot returns 0 without reading it.
const nthRootNumber = numbersImplementation(nthRoot);
const realRoot = (x: number, n = 2) =>
  n === 0 || Number.isNaN(n) || (x < 0 && Math.abs(n % 2) !== 1)
    ? NaN
    : nthRootNumber(x, n);
const rootSignatures = {
  number: realRoot,
  "number, number": realRoot,
  any: realOnly(realRoot, nthRoot),
  "any, any": realOnly(realRoot, nthRoot),
};

mathjs.import(
  {
    // A negative number to an odd-denominator fraction takes its real root:
    // (-8)^(1/3) is -2, where principalPow gives 1 + 1.73i.
    pow: mathjs.typed("pow", {
      "number, number": (x: number, y: number) => {
        // Same as principalPow here, without its typed dispatch.
        if (x >= 0 || Number.isInteger(y)) return x ** y;
        // A NaN base is left to principalPow.
        const sign = x < 0 ? realRootSign(y) : 0;
        return sign === 0 ? principalPow(x, y) : sign * (-x) ** y;
      },
      "any, any": (x: MathType, y: number | Complex) => principalPow(x, y),
    }),
    root: mathjs.typed("root", rootSignatures),
    nthRoot: mathjs.typed("nthRoot", rootSignatures),
    mod: mathjs.typed("mod", {
      "number, number": numberMod,
      // A matrix's entries go through mathjs's number mod, not numberMod.
      "any, any": realOnly(numberMod, mathjsMod),
    }),
    atan2: mathjs.typed("atan2", {
      // mathjs's own number atan2.
      "number, number": Math.atan2,
      "any, any": realOnly(Math.atan2, mathjsAtan2),
    }),
  },
  { override: true },
);

mathjs.import(
  {
    customConstants,
    arccos: mathjs.acos,
    arcsin: mathjs.asin,
    // arctan(y, x) generalizes arctan(y / x), as atan2(y, x) does.
    arctan: (y: number, x?: number) => {
      if (x === undefined) {
        return mathjs.atan(y);
      }
      return mathjs.atan2(y, x);
    },
    arcsec: mathjs.asec,
    arccsc: mathjs.acsc,
    arccot: mathjs.acot,
    arccosh: mathjs.acosh,
    arcsinh: mathjs.asinh,
    arctanh: mathjs.atanh,
    arcsech: mathjs.asech,
    arccsch: mathjs.acsch,
    arccoth: mathjs.acoth,
    grad: mathjs.diff,
  },
  { override: true },
);

// In expressions, max and min take their arguments through `realValues`.
// A plain function: a typed one costs ~80 ns a call, and a "number, number"
// signature would turn a boolean into a number (max(1 > 0, 0.5) would be 1).
(["max", "min"] as const).forEach((name) => {
  const transform = expression.mathWithTransform[name];
  // The transform's one signature, called without its dispatch.
  const implementation = numbersImplementation(transform);
  expression.mathWithTransform[name] = (...args: unknown[]) =>
    implementation(
      ...(args.every((a) => typeof a === "number")
        ? args
        : args.map(realValues)),
    );
});
// mathjs.import would drop a transform attached to typed `map` (it rebuilds
// the function from its signatures), so set the transform directly.
expression.mathWithTransform.map = createUserMapTransform({
  map: mathjs.map as (...args: unknown[]) => unknown,
  matrix: mathjs.matrix as (data: unknown) => unknown,
  mathjsTransform: expression.mathWithTransform.map as RawArgsTransform,
});

export default mathjs;
export { principalPow };
