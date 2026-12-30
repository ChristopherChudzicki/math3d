import { MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { itemReference } from "@/store/scene/itemLabel";

/**
 * Where a new object goes, given the object it is added from, if any, and that
 * object's number: "after object 4, Wind", "to folder Curves", or "at end of
 * list".
 */
const placeLabel = (item?: MathItem, number?: number): string => {
  if (!item) return "at end of list";
  const where = item.type === MathItemType.Folder ? "to" : "after";
  return `${where} ${itemReference(item, number)}`;
};

export default placeLabel;
