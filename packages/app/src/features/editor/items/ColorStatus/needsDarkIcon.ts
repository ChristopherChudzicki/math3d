import tinycolor from "tinycolor2";

/** WCAG 1.4.11's minimum contrast for graphics. */
const MIN_CONTRAST = 3;

/**
 * Whether an icon on `color`, which is opaque, should be dark, not white. Any
 * color too light for white has more than 3:1 contrast with
 * `--color-text-primary`.
 */
const needsDarkIcon = (color: string): boolean =>
  tinycolor.readability("white", color) < MIN_CONTRAST;

export default needsDarkIcon;
