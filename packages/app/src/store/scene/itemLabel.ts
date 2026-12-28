import { mathItemConfigs } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";

/** What to call an item in text: its description, or its type if that is empty. */
const itemLabel = (item: MathItem): string =>
  item.properties.description || mathItemConfigs[item.type].label;

export default itemLabel;
