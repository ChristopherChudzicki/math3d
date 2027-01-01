import { expect, test } from "vitest";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { makeItem, makeSceneFromItems, SceneBuilder } from "@math3d/mock-api";
import type { Scene } from "@math3d/api";
import { actions, reducer } from "./scene.slice";
import type { SceneState } from "./scene.slice";

const MODIFIED = "2026-11-20T12:00:00.000Z";

/** What a save of `state` sends, and the date its response carries. */
const sent = (state: SceneState) => ({
  snapshot: {
    title: state.title,
    items: Object.values(state.items),
    itemOrder: state.order,
  },
  modifiedDate: MODIFIED,
});

const setSceneFrom = (scene: Scene) =>
  actions.setScene({
    key: scene.key,
    author: null,
    items: scene.items,
    order: scene.itemOrder,
    title: scene.title ?? "",
    isLegacy: false,
  });

const load = (scene: Scene) => reducer(undefined, setSceneFrom(scene));

test("markSaved clears dirty when nothing changed since the save began", () => {
  const scene = makeSceneFromItems([]);
  const edited = reducer(load(scene), actions.setTitle({ title: "edited" }));

  const saved = reducer(
    edited,
    actions.markSaved({
      key: scene.key,
      author: null,
      revision: edited.revision,
      ...sent(edited),
    }),
  );

  expect(saved.dirty).toBe(false);
});

test("markSaved leaves dirty set after an edit made during the save", () => {
  const scene = makeSceneFromItems([]);
  const edited = reducer(load(scene), actions.setTitle({ title: "edited" }));
  const { revision } = edited;
  // Already dirty: the counter must still move.
  const typedDuringSave = reducer(
    edited,
    actions.setTitle({ title: "typed during save" }),
  );

  const saved = reducer(
    typedDuringSave,
    actions.markSaved({
      key: scene.key,
      author: null,
      revision,
      ...sent(edited),
    }),
  );

  expect(saved.dirty).toBe(true);
});

test("clean actions, like an animating slider's, do not count as edits", () => {
  const item = makeItem(MIT.Point);
  const scene = makeSceneFromItems([item]);
  const edited = reducer(load(scene), actions.setTitle({ title: "edited" }));
  const { revision } = edited;
  const animated = reducer(
    edited,
    actions.setProperties(
      { id: item.id, type: item.type, properties: { description: "tick" } },
      true,
    ),
  );

  const saved = reducer(
    animated,
    actions.markSaved({
      key: scene.key,
      author: null,
      revision,
      ...sent(edited),
    }),
  );

  expect(saved.dirty).toBe(false);
});

test("markSaved adopts the published key, author, title, and legacy flag", () => {
  const legacy = reducer(
    undefined,
    actions.setScene({
      ...setSceneFrom(makeSceneFromItems([])).payload,
      isLegacy: true,
    }),
  );

  const saved = reducer(
    legacy,
    actions.markSaved({
      key: "new-key",
      author: 7,
      title: "Published",
      isLegacy: false,
      revision: legacy.revision,
      ...sent(legacy),
    }),
  );

  expect(saved).toMatchObject({
    key: "new-key",
    author: 7,
    title: "Published",
    isLegacy: false,
    loaded: true,
  });
});

test("loading a scene clears dirty", () => {
  const first = makeSceneFromItems([]);
  const second = makeSceneFromItems([]);
  const edited = reducer(load(first), actions.setTitle({ title: "edited" }));

  expect(reducer(edited, setSceneFrom(second)).dirty).toBe(false);
});

describe("draft session", () => {
  test("each load starts a session with its own draft id", () => {
    const scene = makeSceneFromItems([]);
    const first = load(scene);
    const second = reducer(first, setSceneFrom(scene));

    expect(second.draftId).not.toBe(first.draftId);
  });

  test("markSaved records the saved version's modifiedDate", () => {
    const edited = reducer(
      load(makeSceneFromItems([])),
      actions.setTitle({ title: "edited" }),
    );

    const saved = reducer(
      edited,
      actions.markSaved({
        key: edited.key ?? "",
        author: null,
        revision: edited.revision,
        ...sent(edited),
      }),
    );

    expect(saved.modifiedDate).toBe(MODIFIED);
  });
});

test("removing a folder removes its entry in the order", () => {
  const scene = makeSceneFromItems([]);
  const [folderId] = scene.itemOrder.main;
  const loaded = load(scene);
  expect(loaded.order[folderId]).toEqual([]);

  const removed = reducer(loaded, actions.remove({ id: folderId }));

  expect(removed.order).not.toHaveProperty(folderId);
});

describe("adding an item", () => {
  const loadFolders = () => {
    const scene = new SceneBuilder();
    scene.folder({}, "A").point({}, "a");
    scene.folder({}, "B").point({}, "b");
    return load(scene.json());
  };
  const select = (state: SceneState, id: string) =>
    reducer(state, actions.setActiveItem({ id }));

  test("`at: end` ignores the selection", () => {
    const next = reducer(
      select(loadFolders(), "a"),
      actions.addNewItem({ type: MIT.Point, at: "end" }),
    );

    expect(next.order).toMatchObject({ A: ["a"], B: ["b", next.activeItemId] });
  });

  test("a folder added `at: end` goes last", () => {
    const next = reducer(
      select(loadFolders(), "a"),
      actions.addNewItem({ type: MIT.Folder, at: "end" }),
    );

    expect(next.order.main).toEqual(["A", "B", next.activeItemId]);
  });

  test("with no folders, an add makes one first", () => {
    const next = reducer(
      load(new SceneBuilder().json()),
      actions.addNewItem({ type: MIT.Point }),
    );

    expect(next.order.main).toHaveLength(1);
    const [folderId] = next.order.main;
    expect(next.items[folderId].type).toBe(MIT.Folder);
    expect(next.order[folderId]).toEqual([next.activeItemId]);
  });

  test("with no folders, adding a folder adds only it", () => {
    const next = reducer(
      load(new SceneBuilder().json()),
      actions.addNewItem({ type: MIT.Folder }),
    );

    expect(next.order.main).toEqual([next.activeItemId]);
  });
});

describe("calculated visibility", () => {
  const loadPoint = (properties: {
    calculatedVisibility: string;
    useCalculatedVisibility: boolean;
  }) => {
    const point = makeItem(MIT.Point, properties);
    return { point, state: load(makeSceneFromItems([point])) };
  };
  const setText = (id: string, calculatedVisibility: string) =>
    actions.setProperties({
      id,
      type: MIT.Point,
      properties: { calculatedVisibility },
    });

  test.each([
    { text: "b", following: true },
    { text: " ", following: false },
  ])(
    "editing the expression to '$text' sets useCalculatedVisibility $following",
    ({ text, following }) => {
      const { point, state } = loadPoint({
        calculatedVisibility: "a",
        useCalculatedVisibility: !following,
      });
      const next = reducer(state, setText(point.id, text));
      expect(next.items[point.id].properties).toMatchObject({
        useCalculatedVisibility: following,
      });
    },
  );

  test("re-sending the same expression leaves it manual", () => {
    const { point, state } = loadPoint({
      calculatedVisibility: "a",
      useCalculatedVisibility: false,
    });
    const next = reducer(state, setText(point.id, "a"));
    expect(next.items[point.id].properties).toMatchObject({
      useCalculatedVisibility: false,
    });
  });

  test("followCalculatedVisibility skips blank expressions and missing items", () => {
    const { point, state } = loadPoint({
      calculatedVisibility: "",
      useCalculatedVisibility: false,
    });
    const next = reducer(
      state,
      actions.followCalculatedVisibility({ ids: [point.id, "missing"] }),
    );
    expect(next.items[point.id].properties).toMatchObject({
      useCalculatedVisibility: false,
    });
  });
});

describe("toggleFolderGraphics", () => {
  const loadFolder = (
    ...points: Partial<MathItem<MIT.Point>["properties"]>[]
  ) => {
    const scene = new SceneBuilder();
    const folder = scene.folder({}, "f");
    points.forEach((properties, i) => folder.point(properties, `p${i}`));
    return load(scene.json());
  };
  const toggle = (state: SceneState) =>
    reducer(state, actions.toggleFolderGraphics({ id: "f" }));
  const visibility = (state: SceneState) =>
    state.order.f.map((id) => {
      const { properties } = state.items[id] as MathItem<MIT.Point>;
      const { visible, useCalculatedVisibility } = properties;
      return { visible, useCalculatedVisibility };
    });
  const on = { visible: true, useCalculatedVisibility: false };
  const off = { visible: false, useCalculatedVisibility: false };

  test("turns all graphics off if any is on, and otherwise all on", () => {
    const hidden = toggle(loadFolder({ visible: false }, { visible: true }));
    expect(visibility(hidden)).toEqual([off, off]);
    expect(hidden.dirty).toBe(true);

    expect(visibility(toggle(hidden))).toEqual([on, on]);
  });

  test("a graphic that follows its Calculated Visibility counts as on, and follows it again once shown", () => {
    const hidden = toggle(
      loadFolder(
        {
          visible: false,
          calculatedVisibility: "a",
          useCalculatedVisibility: true,
        },
        { visible: false },
      ),
    );
    expect(visibility(hidden)).toEqual([off, off]);

    expect(visibility(toggle(hidden))).toEqual([
      { visible: true, useCalculatedVisibility: true },
      on,
    ]);
  });
});
