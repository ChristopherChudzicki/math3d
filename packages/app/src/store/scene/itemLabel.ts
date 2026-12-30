import { mathItemConfigs, MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";

/**
 * What to call an item in text: its description, or its type if that is empty.
 * An axis or grid adds its letters, since every scene has three of each with
 * the same description.
 */
const itemLabel = (item: MathItem): string => {
  const name = item.properties.description || mathItemConfigs[item.type].label;
  switch (item.type) {
    case MathItemType.Axis:
      return `${name} ${item.properties.axis}`;
    case MathItemType.Grid:
      // Spaced, or speech reads the letters as a word: "xy" as "zigh".
      return `${name} ${Array.from(item.properties.axes).join(" ")}`;
    default:
      return name;
  }
};

export default itemLabel;
