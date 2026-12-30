import { isMathGraphic } from "@math3d/mathitem-configs";
import type {
  MathGraphic,
  MathItem,
  MathItemType,
} from "@math3d/mathitem-configs";
import { assertNotNil } from "@/util/predicates";
import { SceneState } from "./interfaces";

type VisibilityProperties = Pick<
  MathGraphic["properties"],
  "calculatedVisibility" | "useCalculatedVisibility"
>;

const hasCalculatedVisibility = (properties: VisibilityProperties) =>
  properties.calculatedVisibility.trim() !== "";

/**
 * What decides whether a graphic is shown: its Calculated Visibility
 * ("following"), or its `visible` toggle, because the user set it by hand
 * ("manual") or because there's no expression ("none").
 */
const visibilityMode = (
  properties: VisibilityProperties,
): "following" | "manual" | "none" => {
  if (!hasCalculatedVisibility(properties)) return "none";
  return properties.useCalculatedVisibility ? "following" : "manual";
};

/**
 * Whether a folder is shown. `visible` is missing when a backend from before
 * the field serves the scene: the frontend and backend deploy in parallel.
 */
const isFolderShown = (
  properties: Partial<MathItem<MathItemType.Folder>["properties"]>,
): boolean => properties.visible ?? true;

const MAIN_FOLDER = "main";
const SETTINGS_FOLDER = "setup";

const findParent = (
  order: SceneState["order"],
  itemId: string,
): string | undefined =>
  Object.keys(order).find((folderId) => order[folderId].includes(itemId));

const getParent = (order: SceneState["order"], itemId: string): string => {
  const parentId = findParent(order, itemId);
  assertNotNil(parentId, "could not find item parent");
  return parentId;
};

const isDescendantOf = (
  order: SceneState["order"],
  id: string,
  candidateAncestor: string,
): boolean => {
  const parent = findParent(order, id);
  if (parent === candidateAncestor) return true;
  if (parent === undefined) return false;
  return isDescendantOf(order, parent, candidateAncestor);
};

const graphicsIn = (
  { items, order }: Pick<SceneState, "items" | "order">,
  folderId: string,
): MathGraphic[] =>
  (order[folderId] ?? []).map((id) => items[id]).filter(isMathGraphic);

/**
 * The id of the item that new items go after: the selected one, unless it is in
 * Setup. Undefined means they go at the end.
 */
const insertAfterId = ({
  activeItemId,
  order,
}: Pick<SceneState, "activeItemId" | "order">): string | undefined =>
  activeItemId === undefined ||
  isDescendantOf(order, activeItemId, SETTINGS_FOLDER)
    ? undefined
    : activeItemId;

export {
  getParent,
  graphicsIn,
  hasCalculatedVisibility,
  insertAfterId,
  isDescendantOf,
  isFolderShown,
  MAIN_FOLDER,
  SETTINGS_FOLDER,
  visibilityMode,
};
