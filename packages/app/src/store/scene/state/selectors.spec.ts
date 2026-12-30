import { SceneBuilder } from "@math3d/mock-api";
import { loadIntoStore, storeWithScene } from "@/test_util/storeWithScene";
import { test } from "vitest";
import { getStore } from "@/store/store";
import type { AppStore } from "@/store/store";
import { actions } from "./scene.slice";
import { graphicTreeOrder, itemNumbers } from "./selectors";

test("graphicTreeOrder returns expected values", () => {
  const scene = new SceneBuilder();
  scene
    .folder({ description: "F1" })
    .point({ description: "F1_point" })
    .line({ description: "F1_line" })
    .explicitSurface({ description: "F1_surfaceA" })
    .implicitSurface({ description: "F1_surfaceB" });
  scene
    .folder({ description: "F2" })
    .point({ description: "F2_point" })
    .line({ description: "F2_line" })
    .parametricSurface({ description: "F2_surfaceA" })
    .explicitSurfacePolar({ description: "F2_surfaceB" });

  const store = getStore();
  loadIntoStore(store, scene);
  const state = store.getState();
  const result = graphicTreeOrder(state);
  const readableResult = Object.fromEntries(
    Object.entries(result).map(([key, value]) => [
      key,
      [state.scene.items[key].properties.description, value],
    ]),
  );
  expect(readableResult).toEqual({
    // Setup first
    "grid-zx": ["Grid", 0],
    "grid-yz": ["Grid", 1],
    "grid-xy": ["Grid", 2],
    "axis-z": ["Axis", 3],
    "axis-y": ["Axis", 4],
    "axis-x": ["Axis", 5],
    // First folder, top to bottom, but surfaces come last
    "1": ["F1_point", 9],
    "2": ["F1_line", 8],
    "3": ["F1_surfaceA", 13],
    "4": ["F1_surfaceB", 12],
    // Second folder, top to bottom, but surfaces come last
    "6": ["F2_point", 7],
    "7": ["F2_line", 6],
    "8": ["F2_surfaceA", 11],
    "9": ["F2_surfaceB", 10],
  });
});

/** Each numbered item's description, in order of its number. */
const numbered = (store: AppStore) => {
  const state = store.getState();
  return Object.entries(itemNumbers(state))
    .sort(([, a = 0], [, b = 0]) => a - b)
    .map(([id, n]) => [n, state.scene.items[id].properties.description]);
};

test("itemNumbers counts the objects in Main across folders, and nothing else", () => {
  const scene = new SceneBuilder();
  const f1 = scene.folder({ description: "F1", isCollapsed: "true" });
  f1.point({ description: "A" });
  f1.point({ description: "B" });
  scene.folder({ description: "Empty" });
  scene.folder({ description: "F2" }).point({ description: "C" });

  expect(numbered(storeWithScene(scene))).toEqual([
    [1, "A"],
    [2, "B"],
    [3, "C"],
  ]);
});

test("itemNumbers follows a move to another folder", () => {
  const scene = new SceneBuilder();
  const f1 = scene.folder({ description: "F1" });
  f1.point({ description: "A" }, "a");
  f1.point({ description: "B" });
  scene
    .folder({ description: "F2" }, "f2")
    .point({ description: "C" })
    .point({ description: "D" });
  const store = storeWithScene(scene);

  store.dispatch(actions.move({ id: "a", newParent: "f2", newIndex: 1 }));

  expect(numbered(store)).toEqual([
    [1, "B"],
    [2, "C"],
    [3, "A"],
    [4, "D"],
  ]);
});
