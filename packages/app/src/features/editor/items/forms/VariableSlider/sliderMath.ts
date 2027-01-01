import type { Playback } from "@math3d/mathitem-configs";
import type { ParseableObjs } from "@math3d/parser";
import plainDecimal from "@/util/plainDecimal";

type SpeedOption = {
  value: string;
  label: string;
  numeric: number;
};

const normalSpeed: SpeedOption = { value: "1", label: "1", numeric: 1 };

const speedOptions: SpeedOption[] = [
  { value: "1/16", label: "1\u204416", numeric: 1 / 16 },
  { value: "1/8", label: "1\u20448", numeric: 1 / 8 },
  { value: "1/4", label: "1\u20444", numeric: 1 / 4 },
  { value: "1/2", label: "1\u20442", numeric: 1 / 2 },
  { value: "3/4", label: "3\u20444", numeric: 3 / 4 },
  normalSpeed,
  { value: "2", label: "2", numeric: 2 },
  { value: "4", label: "4", numeric: 4 },
  { value: "8", label: "8", numeric: 8 },
];

/**
 * The option for a saved speed. Saved speeds aren't validated (by the backend
 * or legacy migration), so an unrecognized one plays at speed 1.
 */
const findSpeed = (value: string): SpeedOption =>
  speedOptions.find((o) => o.value === value) ?? normalSpeed;

/** The next faster (+1) or slower (-1) option, if any. */
const adjacentSpeed = (
  speed: SpeedOption,
  step: 1 | -1,
): SpeedOption | undefined =>
  speedOptions[speedOptions.findIndex((o) => o.value === speed.value) + step];

const fallbacks = { fps: 60, min: -5, max: 5, value: 0, duration: 4 };

type SliderResults = Partial<
  Record<"fps" | "range" | "value" | "duration", unknown>
>;

/**
 * A slider's evaluated numbers, with fallbacks. Results keep their last valid
 * value while an expression errors, so the fallbacks apply only until the
 * first valid evaluation.
 */
const sliderNumbers = (results: SliderResults) => {
  const range = results.range as [number, number] | undefined;
  return {
    fps: typeof results.fps === "number" ? results.fps : fallbacks.fps,
    min: range ? range[0] : fallbacks.min,
    max: range ? range[1] : fallbacks.max,
    value: typeof results.value === "number" ? results.value : fallbacks.value,
    duration:
      typeof results.duration === "number"
        ? results.duration
        : fallbacks.duration,
  };
};

const trueMod = (x: number, modulus: number) => {
  const y = x % modulus;
  return y < 0 ? y + modulus : y;
};

const wrap = (x: number, min: number, max: number) =>
  min + trueMod(x - min, max - min);

const clamp = (x: number, min: number, max: number) =>
  Math.min(Math.max(x, min), max);

type Direction = 1 | -1;
type Position = { value: number; direction: Direction };

/**
 * Moves `value` by `distance`, turning around at each end of the range. A
 * `value` outside the range starts from the nearer end.
 */
const bounce = (
  { value, direction }: Position,
  distance: number,
  min: number,
  max: number,
): Position => {
  const span = max - min;
  // How far along the trip out and back, a loop of twice the range. On the way
  // back `direction` makes it negative, which trueMod puts in the second half.
  const phase = trueMod(
    direction * (clamp(value, min, max) - min) + distance,
    2 * span,
  );
  return phase < span
    ? { value: min + phase, direction: 1 }
    : { value: max - (phase - span), direction: -1 };
};

/**
 * Where playing takes a slider after moving by `distance`, and whether that
 * ends playback. Only back and forth uses `direction`; the others go forward.
 */
const advance = (
  playback: Playback,
  position: Position,
  distance: number,
  min: number,
  max: number,
): Position & { isDone: boolean } => {
  const moved = position.value + distance;
  switch (playback) {
    case "loop":
      return { value: wrap(moved, min, max), direction: 1, isDone: false };
    case "bounce":
      return { ...bounce(position, distance, min, max), isDone: false };
    case "once": {
      const value = clamp(moved, min, max);
      return { value, direction: 1, isDone: value === max };
    }
  }
};

/**
 * The value change per frame at speed 1: one `duration` covers the range.
 */
const sliderStep = (min: number, max: number, fps: number, duration: number) =>
  (max - min) / (fps * duration);

// Copies of Base UI's slider rounding (slider/utils/roundValueToStep), which
// @base-ui/react doesn't export.
const decimalPlaces = (x: number) => {
  if (x === 0) return 0;
  if (Math.abs(x) < 1) {
    const [mantissa, exponent] = x.toExponential().split("e-");
    return (mantissa.split(".")[1]?.length ?? 0) + Number(exponent);
  }
  return x.toString().split(".")[1]?.length ?? 0;
};
const roundValueToStep = (v: number, step: number, min: number) => {
  const nearest = Math.round((v - min) / step) * step + min;
  return Number(
    nearest.toFixed(Math.max(decimalPlaces(step), decimalPlaces(min))),
  );
};

/**
 * Moves `v` by `n` steps without accumulating float error. An on-grid value
 * (as dragging leaves it) lands where dragging there would; an off-grid value
 * (typed, or reached during playback) moves by `n * step`, rounded as Base UI
 * rounds a keyboard step.
 */
const stepValue = (v: number, n: number, min: number, step: number) => {
  const k = (v - min) / step;
  if (Number.isFinite(k) && Math.abs(k - Math.round(k)) <= 1e-6) {
    return roundValueToStep(v + n * step, step, min);
  }
  const places = Math.max(
    decimalPlaces(v),
    decimalPlaces(step),
    decimalPlaces(min),
  );
  return Number((v + n * step).toFixed(places));
};

const valueAssignment = (
  lhs: string,
  v: number,
): ParseableObjs["assignment"] => ({
  lhs,
  rhs: `${v > 0 ? "+" : ""}${plainDecimal(v)}`,
  type: "assignment",
});

export {
  findSpeed,
  adjacentSpeed,
  sliderNumbers,
  advance,
  sliderStep,
  stepValue,
  valueAssignment,
};
export type { Direction, SpeedOption };
