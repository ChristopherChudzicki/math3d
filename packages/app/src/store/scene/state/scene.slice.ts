import { createSlice, nanoid, PayloadAction } from "@reduxjs/toolkit";
import type { CaseReducer } from "@reduxjs/toolkit";
import type { Reducer, UnknownAction } from "redux";
import {
  isMathGraphic,
  mathItemConfigs,
  MathItemType,
} from "@math3d/mathitem-configs";
import type {
  MathGraphic,
  MathItem,
  MathItemPatch,
} from "@math3d/mathitem-configs";
import { keyBy } from "lodash-es";
import { replaceAtPointer } from "@math3d/utils";

import invariant from "tiny-invariant";
import { assertNotNil } from "@/util/predicates";
import {
  sceneContentOf,
  sceneFingerprint,
} from "@/store/scene/drafts/fingerprint";
import type { SceneContent } from "@/store/scene/drafts/fingerprint";
import type { SceneState } from "./interfaces";
import {
  hasCalculatedVisibility,
  isDescendantOf,
  MAIN_FOLDER,
  SETTINGS_FOLDER,
} from "./util";

/** A new item's type, and properties that override that type's defaults. */
type NewItem = {
  [T in MathItemType]: {
    type: T;
    properties?: Partial<MathItem<T>["properties"]>;
  };
}[MathItemType] & {
  /** Adds at the end of the scene, not after the selected item. */
  at?: "end";
};

const getInitialState = (): SceneState => ({
  key: null,
  loaded: false,
  dirty: false,
  revision: 0,
  loadCount: 0,
  author: null,
  items: {},
  nextItemId: 1,
  isLegacy: false,
  activeItemId: undefined,
  activeTabId: MAIN_FOLDER,
  order: {},
  title: "",
  draftId: nanoid(),
  baseline: "",
  saveCount: 0,
  modifiedDate: null,
  savedSince: false,
});

const getParent = (order: SceneState["order"], itemId: string): string => {
  const parentFolderId = Object.keys(order).find((folderId) => {
    return order[folderId].includes(itemId);
  });
  assertNotNil(parentFolderId, "could not find item parent");
  return parentFolderId;
};

/** The Main folder that is selected or holds the selected item, if any. */
const getActiveFolder = (
  order: SceneState["order"],
  activeId: string | undefined,
): string | undefined => {
  if (
    activeId === undefined ||
    isDescendantOf(order, activeId, SETTINGS_FOLDER)
  ) {
    return undefined;
  }
  // Only folders have an entry in `order`.
  return order[activeId] ? activeId : getParent(order, activeId);
};

/** Where a new item goes: after the selected one, or else at the end. */
const placeForNewItem = (
  order: SceneState["order"],
  type: MathItemType,
  activeId: string | undefined,
): { parentId: string; index: number } => {
  const main = order[MAIN_FOLDER];
  const isFolder = type === MathItemType.Folder;
  const activeFolderId = getActiveFolder(order, activeId);
  if (activeId === undefined || activeFolderId === undefined) {
    const parentId = isFolder ? MAIN_FOLDER : main.at(-1);
    assertNotNil(parentId);
    return { parentId, index: order[parentId].length };
  }
  if (isFolder) {
    return { parentId: MAIN_FOLDER, index: main.indexOf(activeFolderId) + 1 };
  }
  // A selected folder isn't among its own items: -1 + 1 puts the item first.
  const index = order[activeFolderId].indexOf(activeId) + 1;
  return { parentId: activeFolderId, index };
};

const insertAtIndex = <T>(array: T[], item: T, index: number) => {
  const insertionIndex = index < 0 ? array.length : index;
  array.splice(insertionIndex, 0, item);
};

/** Makes and stores an item. The caller places it in `order`. */
const createItem = (
  state: SceneState,
  { type, properties }: Pick<NewItem, "type" | "properties">,
): string => {
  const id = `${state.nextItemId}`;
  state.nextItemId += 1;
  invariant(state.items[id] === undefined, "id should be unique");
  const item: MathItem = mathItemConfigs[type].make(id);
  Object.assign(item.properties, properties);
  state.items[id] = item;
  if (type === MathItemType.Folder) state.order[id] = [];
  return id;
};

type SetScenePayload = {
  items: MathItem[];
  order: SceneState["order"];
  title: SceneState["title"];
  isLegacy: SceneState["isLegacy"];
  author: SceneState["author"];
  key: SceneState["key"];
  modifiedDate?: SceneState["modifiedDate"];
  /** An opened draft is unsaved work from the start. */
  dirty?: boolean;
  savedSince?: boolean;
};

/**
 * `true` leaves the scene clean. `"derived"` is clean too, and also isn't a
 * change worth a draft: it follows from the scene, never from an edit.
 */
type Clean = boolean | "derived";

type SceneCaseReducer<P> = CaseReducer<SceneState, PayloadAction<P>>;
const withClean =
  (defaultClean: boolean = true) =>
  <P>(fn: SceneCaseReducer<P>) => {
    return {
      prepare: (payload: P, clean: Clean = defaultClean) => {
        return {
          payload,
          meta: { clean: !!clean, derived: clean === "derived" },
        };
      },
      reducer: fn,
    };
  };

const slice = createSlice({
  name: "scene",
  initialState: getInitialState,
  reducers: {
    setScene: {
      // The draft id is minted here, not in the reducer, to keep it pure.
      prepare: (payload: SetScenePayload) => ({
        payload: { ...payload, draftId: nanoid() },
        meta: { clean: true },
      }),
      reducer: (
        state,
        action: PayloadAction<
          SetScenePayload & { draftId: string },
          string,
          { clean: boolean }
        >,
      ) => {
        const { items, order, title, author, key, isLegacy } = action.payload;
        state.title = title;
        state.items = keyBy(items, (item) => item.id);
        state.order = order;
        state.activeItemId = undefined;
        state.activeTabId = MAIN_FOLDER;
        state.author = author;
        state.key = key;
        state.loaded = true;
        state.loadCount += 1;
        state.dirty = action.payload.dirty ?? false;
        state.isLegacy = isLegacy;
        state.draftId = action.payload.draftId;
        state.baseline = sceneFingerprint({ title, items, itemOrder: order });
        state.modifiedDate = action.payload.modifiedDate ?? null;
        state.savedSince = action.payload.savedSince ?? false;

        invariant(state.order[MAIN_FOLDER], "Main folder should exist.");
        invariant(
          state.order[SETTINGS_FOLDER],
          "Settings folder should exist.",
        );

        const ids = items
          .map((item) => +item.id)
          .filter((id) => !Number.isNaN(id));
        const maxId = Math.max(...ids);
        state.nextItemId = maxId > 0 ? maxId + 1 : 1;
      },
    },
    addNewItem: (state, action: PayloadAction<NewItem>) => {
      const { type, at } = action.payload;
      const { order } = state;
      if (type !== MathItemType.Folder && order[MAIN_FOLDER].length === 0) {
        order[MAIN_FOLDER].push(
          createItem(state, { type: MathItemType.Folder }),
        );
      }
      const activeId = at === "end" ? undefined : state.activeItemId;
      const { parentId, index } = placeForNewItem(order, type, activeId);
      const id = createItem(state, action.payload);
      order[parentId].splice(index, 0, id);

      const folder = state.items[parentId];
      if (folder) {
        invariant(folder.type === MathItemType.Folder, "expected folder");
        folder.properties.isCollapsed = "false";
      }
      state.activeItemId = id;
      state.activeTabId = MAIN_FOLDER;
    },
    remove: (state, action: PayloadAction<{ id: string }>) => {
      const { id } = action.payload;
      delete state.items[id];

      const { order } = state;
      const parentFolderId = getParent(state.order, id);
      order[parentFolderId] = order[parentFolderId].filter(
        (itemId) => itemId !== id,
      );
      delete order[id];

      if (state.activeItemId === id) {
        state.activeItemId = undefined;
      }
    },
    setProperties: withClean(false)<MathItemPatch>((state, action) => {
      const { id, properties: newProperties } = action.payload;
      const item = state.items[id];
      const { properties: oldProperties } = item;
      // @ts-expect-error TODO figure this out + reconisder the unions
      item.properties = { ...oldProperties, ...newProperties };
      // Editing the expression puts it in charge; clearing it hands
      // visibility back to `visible`.
      if (
        isMathGraphic(item) &&
        "calculatedVisibility" in newProperties &&
        newProperties.calculatedVisibility !==
          (oldProperties as MathGraphic["properties"]).calculatedVisibility
      ) {
        item.properties.useCalculatedVisibility = hasCalculatedVisibility(
          item.properties,
        );
      }
    }),
    /** Hands visibility back to each item's Calculated Visibility, if it has one. */
    followCalculatedVisibility: withClean(false)<{ ids: string[] }>(
      (state, action) => {
        action.payload.ids.forEach((id) => {
          const item = state.items[id];
          if (
            item &&
            isMathGraphic(item) &&
            hasCalculatedVisibility(item.properties)
          ) {
            item.properties.useCalculatedVisibility = true;
          }
        });
      },
    ),
    patchProperty: withClean(false)<{
      id: string;
      path: string;
      value: unknown;
    }>((state, action) => {
      const { id, path, value } = action.payload;
      replaceAtPointer(state.items[id].properties, path, value);
    }),
    move: (
      state,
      action: PayloadAction<{
        id: string;
        newParent: string;
        newIndex: number;
      }>,
    ) => {
      const { id, newParent, newIndex } = action.payload;
      const oldParent = getParent(state.order, id);
      state.order[oldParent] = state.order[oldParent].filter((x) => x !== id);
      insertAtIndex(state.order[newParent], id, newIndex);
    },
    setTitle: (state, action: PayloadAction<{ title: string }>) => {
      const { title } = action.payload;
      state.title = title;
    },
    setActiveItem: withClean(true)<{ id: string }>((state, action) => {
      state.activeItemId = action.payload.id;
    }),
    setActiveTab: withClean(true)<{ id: string }>((state, action) => {
      state.activeTabId = action.payload.id;
    }),
    markSaved: withClean(true)<{
      key: string;
      author: SceneState["author"];
      /** Omitted by an in-place save, which must not revert a title typed since. */
      title?: string;
      isLegacy?: boolean;
      revision: number;
      /** The content that was sent. */
      snapshot: SceneContent;
      modifiedDate: string;
    }>((state, action) => {
      const { key, author, title, isLegacy, revision } = action.payload;
      state.key = key;
      state.author = author;
      state.loaded = true;
      if (title !== undefined) state.title = title;
      if (isLegacy !== undefined) state.isLegacy = isLegacy;
      if (state.revision === revision) state.dirty = false;
      state.baseline = sceneFingerprint(action.payload.snapshot);
      state.saveCount += 1;
      state.modifiedDate = action.payload.modifiedDate;
      state.savedSince = false;
    }),
  },
});

const { actions } = slice;

type UnknownMaybeCleanAction = UnknownAction & {
  meta?: { clean?: boolean; derived?: boolean };
};

const reducer: Reducer<SceneState, UnknownMaybeCleanAction> = (
  state,
  action,
) => {
  if (state && action.meta?.derived) {
    const next = slice.reducer(state, action);
    // Until a real edit, the baseline follows derived changes, so a camera or
    // slider change after one doesn't start a draft.
    if (
      next !== state &&
      sceneFingerprint(sceneContentOf(state)) === state.baseline
    ) {
      return { ...next, baseline: sceneFingerprint(sceneContentOf(next)) };
    }
    return next;
  }
  if (!state || !action.type.startsWith("scene/") || action?.meta?.clean) {
    return slice.reducer(state, action);
  }

  return slice.reducer(
    { ...state, dirty: true, revision: state.revision + 1 },
    action,
  );
};

const sceneSlice = { ...slice, reducer };

export type { Clean, NewItem, SceneState };
export default sceneSlice;
export { actions, reducer };
