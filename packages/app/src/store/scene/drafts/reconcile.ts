import { mathItemConfigs, MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { MAIN_FOLDER, SETTINGS_FOLDER } from "@/store/scene/state/util";

type StoredContent = {
  items: MathItem[];
  itemOrder: Record<string, string[]>;
};

/**
 * `item` with exactly its config's properties, or null if its type is unknown
 * or its properties aren't an object.
 */
const fitToConfig = (item: MathItem): MathItem | null => {
  const config = mathItemConfigs[item.type];
  if (config === undefined || typeof item.properties !== "object") return null;
  // A new item has the config's properties, each at its default.
  const fitted = config.make(item.id);
  const known = Object.entries(item.properties).filter(([name]) =>
    Object.hasOwn(fitted.properties, name),
  );
  Object.assign(fitted.properties, Object.fromEntries(known));
  return fitted;
};

const hasWellFormedOrder = ({ items, itemOrder }: StoredContent): boolean => {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (!itemOrder[MAIN_FOLDER] || !itemOrder[SETTINGS_FOLDER]) return false;
  return Object.entries(itemOrder).every(([folderId, childIds]) => {
    const isRoot = folderId === MAIN_FOLDER || folderId === SETTINGS_FOLDER;
    const folder = byId.get(folderId);
    // A deleted folder's key outlives it in saved scenes; it's harmless.
    if (!isRoot && folder === undefined) return true;
    if (!isRoot && folder?.type !== MathItemType.Folder) return false;
    return Array.isArray(childIds) && childIds.every((id) => byId.has(id));
  });
};

/**
 * Stored content fitted to today's item configs, or null if it has an unknown
 * item type or a malformed order. A property missing from an item takes the
 * default a new item gets, and one its config lacks is dropped. The key
 * prefix in `storage.ts` covers the changes this can't make up for.
 *
 * A property added by a newer build is dropped too: an older build can't tell
 * it from a removed one.
 */
const reconcile = <T extends StoredContent>(content: T): T | null => {
  try {
    const items = content.items.map(fitToConfig);
    if (!items.every((item) => item !== null)) return null;
    const fitted = { ...content, items };
    return hasWellFormedOrder(fitted) ? fitted : null;
  } catch {
    return null;
  }
};

export { reconcile };
