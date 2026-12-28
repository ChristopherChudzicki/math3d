import math from "@math3d/custom-mathjs";

/**
 * `x` in full, never with an exponent: 0.00000025, not 2.5e-7. For numbers the
 * app stores as math, where `e` is also Euler's number.
 */
const plainDecimal = (x: number): string =>
  math.format(x, { notation: "fixed" });

export default plainDecimal;
