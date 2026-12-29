import { useEffect } from "react";
import { test, expect, onTestFinished, vi } from "vitest";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { SceneBuilder, makeItem, seedDb } from "@math3d/mock-api";
import {
  act,
  renderTestApp,
  screen,
  SECOND_RENDERER,
  registerSecondRenderer,
  storeRendererPreference,
  userWaits,
  waitFor,
  waitForAppReady,
} from "@/test_util";
import * as select from "@/store/scene/state/selectors";
import { mathScopeId } from "@/store/scene/evaluation/mathScope";
import { RENDERER_PREFERENCE_KEY } from "@/services/renderer/rendererPreference";
import { threeViewport } from "@/test_util/threeViewport";
import type { ThreeViewportProps } from "@/test_util/threeViewport";
import { stubKnotLoaderSupport } from "@/test_util/knotLoaderSupport";

const REQUIRED_ITEMS = ["axis-x", "axis-y", "axis-z", "camera"];

const NoBackend = ({ hooks }: ThreeViewportProps) => {
  useEffect(() => hooks.onUnsupported(new Error("no backend")), [hooks]);
  return null;
};

test("renders the scene with its data loaded and no editor UI", async () => {
  const scene = new SceneBuilder();
  await seedDb.withScene(scene.json());

  const { store } = await renderTestApp(`/app/frame/${scene.key}`);

  // Scene data loads into Redux even though SceneControls is never mounted.
  await waitFor(() =>
    expect(select.hasItems(REQUIRED_ITEMS)(store.getState())).toBe(true),
  );

  // The 3D scene container is present...
  expect(screen.getByTestId("scene")).toBeInTheDocument();

  // ...but none of the editor UI is.
  expect(
    screen.queryByRole("button", { name: "Collapse Controls" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: "Expand Controls" })).toBeNull();
  expect(screen.queryByTestId("toggle-keyboard-button")).toBeNull();
});

test("draws no loading knot, which would show in a capture", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  stubKnotLoaderSupport();
  const scene = new SceneBuilder();
  await seedDb.withScene(scene.json());

  const { store } = await renderTestApp(`/app/frame/${scene.key}`);

  await waitFor(() =>
    expect(select.hasItems(REQUIRED_ITEMS)(store.getState())).toBe(true),
  );
  // Past the knot's show delay.
  await act(() => vi.advanceTimersByTimeAsync(1000));

  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("does not animate a slider saved mid-animation", async () => {
  const item = makeItem(MIT.VariableSlider, { isAnimating: "true" });
  const scene = await seedDb.withSceneFromItems([item]);
  const { store } = await renderTestApp(`/app/frame/${scene.key}`);
  const getValue = () =>
    store.mathScope.get().results.get(mathScopeId(item.id, "value"));
  await waitFor(() => expect(getValue()).toEqual(expect.any(Number)));
  const saved = getValue();

  await userWaits(200);

  expect(getValue()).toBe(saved);
});

test("a missing scene neither alerts nor redirects (silent 404)", async () => {
  const { location, queryClient } = await renderTestApp(
    "/app/frame/does-not-exist",
  );

  await waitForAppReady(queryClient);

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(location.current.pathname).toBe("/app/frame/does-not-exist");
});

test("without ?renderer it draws three.js, whatever the stored preference", async () => {
  registerSecondRenderer();
  storeRendererPreference(SECOND_RENDERER);
  const scene = new SceneBuilder();
  await seedDb.withScene(scene.json());

  await renderTestApp(`/app/frame/${scene.key}`);

  expect(await screen.findByTestId("scene")).toHaveAttribute(
    "data-renderer",
    "threejs",
  );
});

test("a renderer that can't start marks the page failed, with no fallback", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  threeViewport.Component = NoBackend;
  const scene = new SceneBuilder();
  await seedDb.withScene(scene.json());

  await renderTestApp(`/app/frame/${scene.key}`);

  const viewport = await screen.findByTestId("scene");
  await waitFor(() =>
    expect(viewport).toHaveAttribute("data-scene-error", "unsupported"),
  );
  expect(viewport).toHaveAttribute("data-renderer", "threejs");
  expect(viewport).not.toHaveAttribute("data-scene-ready");
  expect(localStorage.getItem(RENDERER_PREFERENCE_KEY)).toBeNull();
});

test.each(["foo", "null"])(
  "?renderer=%s marks the page failed",
  async (renderer) => {
    const scene = new SceneBuilder();
    await seedDb.withScene(scene.json());

    await renderTestApp(`/app/frame/${scene.key}?renderer=${renderer}`);

    expect(await screen.findByTestId("scene")).toHaveAttribute(
      "data-scene-error",
      "invalid-renderer",
    );
  },
);
