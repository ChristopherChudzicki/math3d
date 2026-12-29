import React from "react";
import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { SceneBuilder, makeItem } from "@math3d/mock-api";
import { MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import invariant from "tiny-invariant";
import type { AxesRange, Coords } from "@math3d/viewport-spec";
import { storeWithScene } from "@/test_util/storeWithScene";
import { fromUi } from "@/features/viewport/shared/coordinates";
import { useCameraSpec } from "./camera";

const range: AxesRange = [
  [-5, 5],
  [-5, 5],
  [-5, 5],
];
const scale: Coords = [1, 2, 0.5];

const renderCameraSpec = (
  scene: SceneBuilder,
  camera: MathItem<MathItemType.Camera>,
) => {
  const store = storeWithScene(scene);
  return renderHook(() => useCameraSpec(camera, range, scale), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
};

const sceneCamera = (scene: SceneBuilder) => {
  const camera = scene.items.find((x) => x.id === "camera");
  invariant(camera?.type === MathItemType.Camera);
  return camera;
};

test("defaults the camera and its controls before anything evaluates", () => {
  // A camera the scene doesn't hold has no results.
  const { result } = renderCameraSpec(
    new SceneBuilder(),
    makeItem(MathItemType.Camera, {}, "unevaluated"),
  );
  expect(result.current).toEqual({
    camera: {
      position: fromUi([0.5, -2, 0.5], range, scale, false),
      target: fromUi([0, 0, 0], range, scale, false),
    },
    orthographic: false,
    controls: { rotate: true, pan: true, zoom: true },
  });
});

test("reports an orthographic camera", () => {
  const scene = new SceneBuilder().camera({ isOrthographic: "true" });
  const { result } = renderCameraSpec(scene, sceneCamera(scene));
  expect(result.current.orthographic).toBe(true);
});

test.each(["rotate", "pan", "zoom"] as const)(
  "disabling %s leaves the other controls enabled",
  (disabled) => {
    const scene = new SceneBuilder().camera({
      isRotateEnabled: String(disabled !== "rotate"),
      isPanEnabled: String(disabled !== "pan"),
      isZoomEnabled: String(disabled !== "zoom"),
    });
    const { result } = renderCameraSpec(scene, sceneCamera(scene));
    expect(result.current.controls).toEqual({
      rotate: true,
      pan: true,
      zoom: true,
      [disabled]: false,
    });
  },
);

test.each([
  { useRelative: false, position: [0.2, -0.4, 0.2], target: [-0.1, 1.2, 0.6] },
  { useRelative: true, position: [1, -2, 1], target: [-0.5, 6, 3] },
])(
  "converts the stored position and target to view coordinates (useRelative $useRelative)",
  ({ useRelative, position, target }) => {
    const scene = new SceneBuilder().camera({
      useRelative: String(useRelative),
      position: String.raw`\left[1,-1,2\right]`,
      target: String.raw`\left[-0.5,3,6\right]`,
    });
    const { result } = renderCameraSpec(scene, sceneCamera(scene));
    const { camera } = result.current;
    expect(camera.position).toEqual(position.map((x) => expect.closeTo(x)));
    expect(camera.target).toEqual(target.map((x) => expect.closeTo(x)));
  },
);
