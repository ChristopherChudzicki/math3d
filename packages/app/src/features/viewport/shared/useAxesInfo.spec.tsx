import React from "react";
import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { SceneBuilder } from "@math3d/mock-api";
import { storeWithScene } from "@/test_util/storeWithScene";
import useAxesInfo from "./useAxesInfo";

const axesRange = (scene: SceneBuilder) => {
  const store = storeWithScene(scene);
  const { result } = renderHook(() => useAxesInfo(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  return result.current.range;
};

test("a bound with no valid value falls back to a new axis's bound", () => {
  const broken = "-2,7";
  const scene = new SceneBuilder()
    .axis("x", { min: broken, max: "3" })
    .axis("y", { min: "-3", max: broken })
    .axis("z", { min: broken, max: broken });
  expect(axesRange(scene)).toEqual([
    [-5, 3],
    [-3, 5],
    [-5, 5],
  ]);
});
