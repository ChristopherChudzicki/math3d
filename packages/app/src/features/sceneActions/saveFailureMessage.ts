import { refusedMath } from "@math3d/api";
import { mathItemConfigs } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import itemLabel from "@/store/scene/itemLabel";
import { failureMessage } from "@/util/failureCopy";

/**
 * What to tell the user when saving or sharing `items` failed. For math the
 * API refused, it names only the first item and field: the editor already
 * marks each such field with what is wrong, as a "critical error". `numbers`
 * is `select.itemNumbers`.
 */
const saveFailureMessage = (
  error: unknown,
  items: MathItem[],
  numbers: Partial<Record<string, number>>,
  {
    action = "save",
    otherwise = failureMessage(error),
  }: { action?: "save" | "share"; otherwise?: string } = {},
): string => {
  const [first, ...rest] = refusedMath(error);
  const item = first && items[first.itemIndex];
  if (!item) return otherwise;
  const fields: Record<string, { label: string } | undefined> =
    mathItemConfigs[item.type].properties;
  const label = fields[first.property]?.label ?? first.property;
  const number = numbers[item.id];
  const name =
    number === undefined
      ? `“${itemLabel(item)}”`
      : `object ${number} (“${itemLabel(item)}”)`;
  const where = first.isParameter
    ? `A parameter name in ${name}`
    : `The math for ${label} in ${name}`;
  // An item's functions share their parameters, so one bad name is refused in
  // each: a surface's expression, a range and its color.
  const others = rest.filter(
    ({ itemIndex, isParameter }) =>
      !(first.isParameter && isParameter && itemIndex === first.itemIndex),
  );
  return others.length > 0
    ? `Couldn’t ${action}. ${where} has a critical error, and other fields do too. Fix them, then ${action} again.`
    : `Couldn’t ${action}. ${where} has a critical error. Fix it, then ${action} again.`;
};

export default saveFailureMessage;
