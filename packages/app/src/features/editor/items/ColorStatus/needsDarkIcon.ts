import { hexToRgb } from "@math3d/mathitem-configs";

/** WCAG 1.4.11's minimum contrast for graphics. */
const MIN_CONTRAST = 3;

/** WCAG's contrast ratio between white and the `#rrggbb` color `hex`. */
const contrastWithWhite = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};

/**
 * Whether an icon on `hex`, a `#rrggbb` color, should be dark, not white. Any
 * color too light for white has more than 3:1 contrast with
 * `--color-text-primary`.
 */
const needsDarkIcon = (hex: string): boolean =>
  contrastWithWhite(hex) < MIN_CONTRAST;

export default needsDarkIcon;
