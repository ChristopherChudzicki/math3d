import { refusedMath } from "@math3d/api";
import { mathItemConfigs } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { failureMessage } from "@/util/failureCopy";

/**
 * What to tell the user when saving `items` failed. For math the API refused,
 * it names only the first item and field: the editor already marks each such
 * field with what is wrong.
 */
const saveFailureMessage = (
  error: unknown,
  items: MathItem[],
  otherwise: string = failureMessage(error),
): string => {
  const [first, ...others] = refusedMath(error);
  const item = first && items[first.itemIndex];
  if (!item) return otherwise;
  const fields: Record<string, { label: string } | undefined> =
    mathItemConfigs[item.type].properties;
  const label = fields[first.property]?.label ?? first.property;
  const where = `The math for ${label} in “${item.properties.description}”`;
  return others.length > 0
    ? `Couldn’t save. ${where} has an error, and other fields do too. Fix them, then save again.`
    : `Couldn’t save. ${where} has an error. Fix it, then save again.`;
};

export default saveFailureMessage;
