import tinycolor from "tinycolor2";

/** WCAG 1.4.11's minimum contrast for graphics. */
const MIN_CONTRAST = 3;

/**
 * Whether an icon on `color` should be dark, not white. Any color too light
 * for white has more than 3:1 contrast with `--color-text-primary`.
 */
const needsDarkIcon = (color: string): boolean => {
  const parsed = tinycolor(color);
  // Contrast ignores alpha, so blend the color with the white page behind it.
  const seen = tinycolor.mix(
    "white",
    parsed.clone().setAlpha(1),
    parsed.getAlpha() * 100,
  );
  return tinycolor.readability("white", seen) < MIN_CONTRAST;
};

export default needsDarkIcon;
