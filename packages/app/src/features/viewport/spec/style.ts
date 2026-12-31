import tinycolor from "tinycolor2";
import { opaqueHex } from "@math3d/mathitem-configs";
import type { RGBA } from "@math3d/viewport-spec";

/** An item label's text when it should be drawn, else `null`. */
export const visibleLabel = (
  text: string,
  visible: boolean | undefined,
): string | null => (visible && text ? text : null);

/** `opaqueHex(text)` with `opacity`, as RGBA in [0, 1]. */
export const parseColor = (text: string, opacity: number): RGBA => {
  const { r, g, b } = tinycolor(opaqueHex(text)).toRgb();
  const alpha = Number.isFinite(opacity)
    ? Math.min(Math.max(opacity, 0), 1)
    : 1;
  return [r / 255, g / 255, b / 255, alpha];
};

type BaseResults = {
  opacity?: number;
  zBias?: number;
  zIndex?: number;
};

/** Color and depth ordering, defaulted until their results evaluate. */
export const baseStyle = (
  { opacity, zBias, zIndex }: BaseResults,
  color: string,
): { color: RGBA; zBias: number; zIndex: number } => ({
  color: parseColor(color, opacity ?? 1),
  zBias: zBias ?? 0,
  zIndex: zIndex ?? 0,
});

/** A sample count of at least 2, so samplers never step by Δ/0. */
export const sampleCount = (n: number | undefined, fallback: number): number =>
  Math.max(2, Math.round(n ?? fallback));
