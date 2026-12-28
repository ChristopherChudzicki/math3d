import { isComplex, isMatrix } from "mathjs";
import type { Complex } from "mathjs";

/** Whether `z`'s imaginary part is rounding error, so `z` is its real part. */
const isNearlyReal = (z: Complex): boolean => Math.abs(z.im) < 1e-10;

/**
 * `x` with each complex number, alone or as an entry, replaced by `f` of it.
 * `x` itself when nothing changes.
 */
const mapComplex = (x: unknown, f: (z: Complex) => unknown): unknown => {
  if (typeof x === "number") return x;
  if (isComplex(x)) return f(x);
  if (Array.isArray(x)) {
    let out: unknown[] | undefined;
    for (let i = 0; i < x.length; i += 1) {
      const value = mapComplex(x[i], f);
      if (!Object.is(value, x[i])) {
        out ??= x.slice();
        out[i] = value;
      }
    }
    return out ?? x;
  }
  if (isMatrix(x)) {
    const data = x.valueOf();
    return mapComplex(data, f) === data ? x : x.map((v) => mapComplex(v, f));
  }
  return x;
};

/** `x` with each complex number its real part if nearly real, else NaN. */
const realValues = (x: unknown): unknown =>
  mapComplex(x, (z) => (isNearlyReal(z) ? z.re : NaN));

/** `x` with each nearly real complex number its real part. */
const nearlyRealAsReal = (x: unknown): unknown =>
  mapComplex(x, (z) => (isNearlyReal(z) ? z.re : z));

/**
 * A function with no complex form, where mathjs's own throws for a complex
 * argument. Its arguments go through `realValues`, then to `numbers` if all
 * are numbers, else to `other` (mathjs's function, for vectors and
 * matrices). Why: the "an input with no real value gives a value, not a
 * throw" tests in mathjs.spec.ts.
 */
const realOnly =
  <N extends (...args: number[]) => unknown>(
    numbers: N,
    // `never[]`, so any mathjs function is assignable: its typings name
    // specific argument types.
    other: (...args: never[]) => unknown,
  ) =>
  (...args: unknown[]): unknown => {
    const real = args.map(realValues);
    return real.every((a) => typeof a === "number")
      ? numbers(...real)
      : (other as (...a: unknown[]) => unknown)(...real);
  };

export { isNearlyReal, nearlyRealAsReal, realOnly, realValues };
