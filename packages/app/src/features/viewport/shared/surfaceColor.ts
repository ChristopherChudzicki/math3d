import tinycolor from "tinycolor2";
import { opaqueHex } from "@math3d/mathitem-configs";

type SurfaceColorFunc = (
  x: number,
  y: number,
  z: number,
  u: number,
  v: number,
) => number;

/**
 * An explicit surface's color function takes only `(x, y, z)`; its surface
 * parameters are x and y. Called with five arguments, it would throw.
 */
const explicitColorFunc =
  (color: (x: number, y: number, z: number) => number): SurfaceColorFunc =>
  (x, y, z) =>
    color(x, y, z);

/**
 * A solid-colored surface's gridline color, as math3d-react drew it: the
 * surface color with its HSL lightness L scaled by 1 − 0.75·(1 − L).
 */
const gridlineColor = (color: string): string => {
  const hsl = tinycolor(opaqueHex(color)).toHsl();
  return tinycolor({
    ...hsl,
    l: hsl.l * (1 - 0.75 * (1 - hsl.l)),
  }).toHexString();
};

export { explicitColorFunc, gridlineColor };
export type { SurfaceColorFunc };
