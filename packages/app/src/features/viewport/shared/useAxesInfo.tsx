import { MathItemType } from "@math3d/mathitem-configs";
import { useAppSelector } from "@/store/hooks";
import * as select from "@/store/scene/state/selectors";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathItemResults } from "@/store/scene/evaluation/mathScope";
import { useMemo } from "react";
import invariant from "tiny-invariant";

const axisProps = ["min", "max", "scale"] as const;

type AxesInfo = {
  range: [[number, number], [number, number], [number, number]];
  scale: [number, number, number];
};

const AXES = ["axis-x", "axis-y", "axis-z"];

/** Where each axis is in `range` and `scale`. */
const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;

/**
 * Used for a bound that has had no valid value since the scene loaded. The
 * values are math3d-react's, whose scenes are saved with such bounds.
 */
const FALLBACK_MIN = -5;
const FALLBACK_MAX = 5;

/** The axes' range and scale, from the scene's three axis items. */
const useAxesInfo = (): AxesInfo => {
  const [axisX, axisY, axisZ] = useAppSelector((state) =>
    select.getItems(state, AXES),
  );
  invariant(axisX.type === MathItemType.Axis, "x is not an axis");
  invariant(axisY.type === MathItemType.Axis, "y is not an axis");
  invariant(axisZ.type === MathItemType.Axis, "z is not an axis");
  const mathScope = useMathScope();
  const xRange = useMathItemResults(mathScope, axisX, axisProps);
  const yRange = useMathItemResults(mathScope, axisY, axisProps);
  const zRange = useMathItemResults(mathScope, axisZ, axisProps);
  const range = useMemo(() => {
    const value: AxesInfo["range"] = [
      [xRange.min ?? FALLBACK_MIN, xRange.max ?? FALLBACK_MAX],
      [yRange.min ?? FALLBACK_MIN, yRange.max ?? FALLBACK_MAX],
      [zRange.min ?? FALLBACK_MIN, zRange.max ?? FALLBACK_MAX],
    ];
    return value;
  }, [xRange.min, xRange.max, yRange.min, yRange.max, zRange.min, zRange.max]);
  const scale = useMemo(() => {
    const value: AxesInfo["scale"] = [
      xRange.scale ?? 1,
      yRange.scale ?? 1,
      zRange.scale ?? 1,
    ];
    return value;
  }, [xRange.scale, yRange.scale, zRange.scale]);
  return { range, scale };
};

export { AXIS_INDEX };
export default useAxesInfo;
