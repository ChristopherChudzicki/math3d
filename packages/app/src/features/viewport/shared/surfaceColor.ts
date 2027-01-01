import { hexOrDefault, hexToRgb, rgbToHex } from "@math3d/mathitem-configs";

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
  const [r, g, b] = hexToRgb(hexOrDefault(color));
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const scaled = l * (1 - 0.75 * (1 - l));
  // With hue and saturation fixed, a channel's distance from the lightness is
  // proportional to `spread`, which is 0 for black and white.
  const spread = (lightness: number) => Math.min(lightness, 1 - lightness);
  const ratio = max === min ? 0 : spread(scaled) / spread(l);
  const channel = (c: number) => scaled + (c - l) * ratio;
  return rgbToHex([channel(r), channel(g), channel(b)]);
};

export { explicitColorFunc, gridlineColor };
export type { SurfaceColorFunc };
