import { mathItemConfigs, MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { upperFirst } from "lodash-es";

/**
 * What to call an item in text: the first line of its description, or its type
 * if that is empty. An axis or grid adds its letters, since every scene has
 * three of each with the same description.
 */
const itemLabel = (item: MathItem): string => {
  const [firstLine] = item.properties.description.trim().split("\n", 1);
  const name = firstLine || mathItemConfigs[item.type].label;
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

const folderLabel = (folder: MathItem): string => {
  const name = itemLabel(folder);
  // A new folder's description is "Folder".
  return name === mathItemConfigs[MathItemType.Folder].label
    ? "folder"
    : `folder ${name}`;
};

/**
 * What to call an item in a sentence, given its `select.itemNumber`: "object 4,
 * Wind" or "folder Curves".
 */
const itemReference = (item: MathItem, number?: number): string => {
  if (item.type === MathItemType.Folder) return folderLabel(item);
  const name = itemLabel(item);
  return number === undefined ? name : `object ${number}, ${name}`;
};

/** Accessible name of the group around an item: "Object 4, Wind". */
const itemGroupName = (item: MathItem, number?: number): string =>
  upperFirst(itemReference(item, number));

/**
 * Accessible name of an item's form: "Object 4, Vector". The form is inside a
 * group with the item's own name, and speech reads both, so this one gives the
 * type. An item without a number keeps its own name.
 */
const itemFormName = (item: MathItem, number?: number): string =>
  number === undefined
    ? itemGroupName(item)
    : `Object ${number}, ${mathItemConfigs[item.type].label}`;

export default itemLabel;
export { itemFormName, itemGroupName, itemReference };
