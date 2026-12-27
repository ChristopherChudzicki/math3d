import { refusedMath } from "@math3d/api";
import { mathItemConfigs } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { failureMessage } from "@/util/failureCopy";

/**
 * What to tell the user when saving or sharing `items` failed. For math the
 * API refused, it names only the first item and field: the editor already
 * marks each such field with what is wrong, as a "critical error".
 */
const saveFailureMessage = (
  error: unknown,
  items: MathItem[],
  {
    action = "save",
    otherwise = failureMessage(error),
  }: { action?: "save" | "share"; otherwise?: string } = {},
): string => {
  const [first, ...rest] = refusedMath(error);
  const item = first && items[first.itemIndex];
  if (!item) return otherwise;
  const config = mathItemConfigs[item.type];
  const fields: Record<string, { label: string } | undefined> =
    config.properties;
  const label = fields[first.property]?.label ?? first.property;
  const name = item.properties.description || config.label;
  const where = first.isParameter
    ? `A parameter name in “${name}”`
    : `The math for ${label} in “${name}”`;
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
