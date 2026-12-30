import { MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import itemLabel from "@/store/scene/itemLabel";

/**
 * Where a new object goes, given the object it is added from, if any: "after
 * P1", "to Curves" for a folder, or "at end of list".
 */
const placeLabel = (item?: MathItem): string => {
  if (!item) return "at end of list";
  const where = item.type === MathItemType.Folder ? "to" : "after";
  return `${where} ${itemLabel(item)}`;
};

export default placeLabel;
