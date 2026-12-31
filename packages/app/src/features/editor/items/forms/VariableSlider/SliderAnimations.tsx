import React, { useRef } from "react";
import { shallowEqual } from "react-redux";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";

import { useAppDispatch, useAppSelector } from "@/store/hooks";
import type { RootState } from "@/store/store";
import { actions } from "@/store/scene/state/scene.slice";
import * as select from "@/store/scene/state/selectors";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import {
  mathScopeId,
  useMathResults,
} from "@/store/scene/evaluation/mathScope";
import { useFrameTicks } from "@/util/hooks/useFrameTicks";
import {
  bounce,
  clamp,
  findSpeed,
  sliderNumbers,
  sliderStep,
  valueAssignment,
  wrap,
} from "./sliderMath";
import type { Direction } from "./sliderMath";

const resultNames = ["duration", "range", "fps", "isAnimating"] as const;

// Undefined only transiently, between a slider's removal and the commit that
// unmounts its animation.
const sliderItem = (state: RootState, id: string) =>
  state.scene.items[id] as MathItem<MIT.VariableSlider> | undefined;

/**
 * Advances slider `id` after animation frames while it's animating.
 */
const useSliderAnimation = (id: string) => {
  const dispatch = useAppDispatch();
  const lhs = useAppSelector((s) => sliderItem(s, id)?.properties.value.lhs);
  const speedValue = useAppSelector(
    (s) => sliderItem(s, id)?.properties.speedMultiplier,
  );
  const playback = useAppSelector(
    (s) => sliderItem(s, id)?.properties.playback,
  );
  const directionRef = useRef<Direction>(1);
  const mathScope = useMathScope();
  const results = useMathResults(mathScope, id, resultNames);
  const { fps, min, max, duration } = sliderNumbers(results);
  const isAnimating = !!results.isAnimating;
  const speed = speedValue ? findSpeed(speedValue).numeric : 1;
  const increment = sliderStep(min, max, fps, duration) * speed;

  useFrameTicks(
    (elapsed) => {
      // Read at tick time, not from React state: evaluation is synchronous, so
      // this includes a value the user set since the last render. It's absent
      // while the value expression is invalid, which pauses playback.
      const value = mathScope.results.get(mathScopeId(id, "value"));
      if (typeof value !== "number" || lhs === undefined) return;
      const distance = elapsed * increment;
      let next: number;
      let direction: Direction = 1;
      if (playback === "bounce") {
        ({ value: next, direction } = bounce(
          value,
          distance,
          directionRef.current,
          min,
          max,
        ));
      } else if (playback === "once") {
        next = clamp(value + distance, min, max);
      } else {
        next = wrap(value + distance, min, max);
      }
      directionRef.current = direction;
      const isDone = playback === "once" && next === max;
      dispatch(
        actions.setProperties(
          {
            id,
            type: MIT.VariableSlider,
            properties: {
              value: valueAssignment(lhs, next),
              ...(isDone && { isAnimating: "false" }),
            },
          },
          /* clean */ true,
        ),
      );
    },
    isAnimating ? fps : null,
  );
};

const SliderAnimation: React.FC<{ id: string }> = ({ id }) => {
  useSliderAnimation(id);
  return null;
};

const sliderIds = (state: RootState) =>
  Object.values(state.scene.items)
    .filter((item) => item.type === MIT.VariableSlider)
    .map((item) => item.id);

/**
 * Animates sliders. This lives outside the slider's form so animation
 * continues while the form is unmounted (e.g., on another sidebar tab) and runs
 * once per slider while the drag overlay shows a copy of the form. Mount it
 * only where the scene is editable: still renders (e.g., `FramePage`) show
 * saved values.
 */
const SliderAnimations: React.FC = () => {
  const ids = useAppSelector(sliderIds, shallowEqual);
  // Item ids recur across scenes. Remount so a recurring id can't tick once
  // with the previous scene's isAnimating/fps results.
  const loadCount = useAppSelector(select.loadCount);
  return (
    <React.Fragment key={loadCount}>
      {ids.map((id) => (
        <SliderAnimation key={id} id={id} />
      ))}
    </React.Fragment>
  );
};

export default SliderAnimations;
