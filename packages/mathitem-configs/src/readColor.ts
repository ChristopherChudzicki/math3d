import cssColorNames from "./cssColorNames";

/** Red, green and blue, from 0 to 1. */
type RGB = [number, number, number];

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/;
const RGB_TEXT = /^rgb\( *([0-9]{1,3}) *, *([0-9]{1,3}) *, *([0-9]{1,3}) *\)$/;
const HSL_TEXT =
  /^hsl\( *([0-9]{1,3}) *, *([0-9]{1,3})% *, *([0-9]{1,3})% *\)$/;

const rgbToHex = (rgb: RGB): string =>
  `#${rgb
    .map((c) =>
      Math.round(255 * c)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** The channels of a `#rrggbb` color. */
const hexToRgb = (hex: string): RGB => {
  const channel = (start: number) =>
    parseInt(hex.slice(start, start + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
};

/**
 * The color at hue `h`, saturation `s` and lightness `l`, each from 0 to 1: the
 * "HSL to RGB alternative" formula in Wikipedia's "HSL and HSV".
 */
const hslToRgb = (h: number, s: number, l: number): RGB => {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + 12 * h) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};

/**
 * The three numbers `pattern` finds in `text`, each as a fraction of its
 * maximum, or `undefined` if it doesn't match or one is over its maximum.
 */
const fractions = (
  text: string,
  pattern: RegExp,
  maxima: [number, number, number],
): [number, number, number] | undefined => {
  const match = pattern.exec(text);
  if (!match) return undefined;
  const [x, y, z] = maxima.map((max, i) => Number(match[i + 1]) / max);
  return Math.max(x, y, z) <= 1 ? [x, y, z] : undefined;
};

/**
 * `text` as `#rrggbb`, or `undefined` if it isn't a color a graphic can have. A
 * color map's name isn't a color here. The API's copy of this rule is
 * webserver/scenes/schemas/colors.py; color_cases.json beside it tests both.
 */
const readColor = (text: string): string | undefined => {
  const color = text.toLowerCase();
  if (HEX.test(color)) {
    return color.length === 7 ? color : color.replace(/[0-9a-f]/g, "$&$&");
  }
  const rgb = fractions(color, RGB_TEXT, [255, 255, 255]);
  if (rgb) return rgbToHex(rgb);
  const hsl = fractions(color, HSL_TEXT, [360, 100, 100]);
  if (hsl) return rgbToHex(hslToRgb(...hsl));
  return cssColorNames.get(color);
};

export type { RGB };
export { hexToRgb, hslToRgb, readColor, rgbToHex };
