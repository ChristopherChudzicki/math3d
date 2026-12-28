import { mathItemConfigs } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";

/** What to call an item in an accessible name. */
const itemLabel = (item: MathItem): string =>
  item.properties.description || mathItemConfigs[item.type].label;

export default itemLabel;
