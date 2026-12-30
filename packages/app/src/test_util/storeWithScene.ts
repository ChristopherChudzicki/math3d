import type { SceneBuilder } from "@math3d/mock-api";
import { getStore } from "@/store/store";
import type { AppStore } from "@/store/store";
import { actions } from "@/store/scene/state/scene.slice";

export type SceneInput = Pick<
  SceneBuilder,
  "items" | "itemOrder" | "title" | "key" | "isLegacy" | "author"
>;

/** Loads `scene` in place of the scene `store` holds. */
export const loadIntoStore = (store: AppStore, scene: SceneInput) => {
  store.dispatch(actions.setScene({ ...scene, order: scene.itemOrder }));
};

/** A fresh store with `scene` loaded and evaluated. */
export const storeWithScene = (scene: SceneInput) => {
  const store = getStore();
  loadIntoStore(store, scene);
  return store;
};
