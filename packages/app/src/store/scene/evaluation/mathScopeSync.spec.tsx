import { act } from "react";
import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { SceneBuilder } from "@math3d/mock-api";
import { loadIntoStore } from "@/test_util/storeWithScene";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import { getStore } from "@/store/store";
import type { AppStore } from "@/store/store";
import { actions } from "@/store/scene/state/scene.slice";
import { useMathScope } from "./useMathScope";

const sceneWithVariable = () => {
  const scene = new SceneBuilder();
  scene.folder().variable();
  const variable = scene.items.find((item) => item.type === MIT.Variable);
  if (!variable) throw new Error("expected a variable");
  return { scene, valueId: `${variable.id}-value` };
};

const restore = (store: AppStore) => {
  const preloadedState = JSON.parse(JSON.stringify(store.getState()));
  return { preloadedState, restored: getStore({ preloadedState }) };
};

test("useMathScope follows the fresh MathScope that setScene swaps in", () => {
  const store = getStore();
  const first = sceneWithVariable();
  loadIntoStore(store, first.scene);
  const firstScope = store.mathScope.get();
  const { result } = renderHook(() => useMathScope(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });

  act(() => loadIntoStore(store, new SceneBuilder()));

  expect(result.current).toBe(store.mathScope.get());
  expect(result.current).not.toBe(firstScope);
  expect(result.current.results.has(first.valueId)).toBe(false);
});

test("a store restored from JSON evaluates its items", () => {
  const store = getStore();
  const { scene, valueId } = sceneWithVariable();
  loadIntoStore(store, scene);

  const { restored } = restore(store);

  expect(restored.mathScope.get().results.has(valueId)).toBe(true);
});

test("a store restored from JSON continues its own item ids", () => {
  const store = getStore();
  loadIntoStore(store, sceneWithVariable().scene);
  const { preloadedState, restored } = restore(store);

  store.dispatch(actions.addNewItem({ type: MIT.Point }));
  restored.dispatch(actions.addNewItem({ type: MIT.Point }));

  expect(restored.getState().scene.items).toHaveProperty(
    `${preloadedState.scene.nextItemId}`,
  );
});

test("a variable in a hidden folder is evaluated, on load and after a toggle", () => {
  const scene = new SceneBuilder();
  scene.folder({ visible: false }, "f").variable({}, "v");
  const store = getStore();
  loadIntoStore(store, scene);
  const isEvaluated = () => store.mathScope.get().results.has("v-value");
  expect(isEvaluated()).toBe(true);

  store.dispatch(actions.toggleFolderVisibility({ id: "f" }));
  store.dispatch(actions.toggleFolderVisibility({ id: "f" }));
  expect(isEvaluated()).toBe(true);
});
