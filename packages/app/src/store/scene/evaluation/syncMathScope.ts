import {
  WidgetType,
  MathItemType,
  MathItemConfig,
  PropertyConfig,
  MathItem,
  mathItemConfigs,
  MathItemPatch,
} from "@math3d/mathitem-configs";
import { filter as collectionFilter } from "lodash-es";
import invariant from "tiny-invariant";
import { isNotNil } from "@/util/predicates";
import type { IdentifiedParseable } from "@math3d/mathscope";
import type {
  Parseable,
  ParseableObjs,
  ValidatedParseable,
  ValidatedParseableObjs,
} from "@math3d/parser";
import { AppMathScope } from "@/store/scene/state/interfaces";
import { axisBoundName } from "./axisHelpers";

const mathScopeId = (itemId: string, propName: string) =>
  `${itemId}-${propName}`;

const MATH_WIDGETS = new Set([
  WidgetType.MathValue,
  WidgetType.MathAssignment,
  WidgetType.MathBoolean,
  WidgetType.CustomMath,
]);

const getMathProperties = <T extends MathItemType>(
  config: MathItemConfig<T>,
): PropertyConfig<string, unknown>[] =>
  collectionFilter(config.properties, (p) => MATH_WIDGETS.has(p.widget));

/**
 * An axis's min and max define the scope's `$$x_min` etc., which the axis
 * helpers read.
 */
const toParseableObj = (
  item: MathItemPatch,
  propName: string,
  expr: string,
): ParseableObjs["expr"] | ValidatedParseableObjs["assignment"] => {
  if (
    item.type === MathItemType.Axis &&
    (propName === "min" || propName === "max")
  ) {
    const { axis } = (item as MathItemPatch<MathItemType.Axis>).properties;
    invariant(axis, "An axis's bounds sync together with its axis property.");
    return {
      type: "assignment",
      lhs: axisBoundName(axis, propName),
      rhs: expr,
      appWritten: "lhs",
    };
  }
  return { expr, type: "expr" };
};

const getIdentifiedExpressions = (
  items: MathItemPatch[],
): IdentifiedParseable<ValidatedParseable>[] =>
  items.flatMap((item) => {
    const config = mathItemConfigs[item.type];
    const mathProperties = getMathProperties(config);
    const properties = item.properties as Partial<Record<string, Parseable>>;
    return mathProperties.flatMap((prop) => {
      const parseable = properties[prop.name];
      if (!isNotNil(parseable)) return [];
      const parseableObj =
        typeof parseable === "string"
          ? toParseableObj(item, prop.name, parseable)
          : parseable;
      return {
        id: mathScopeId(item.id, prop.name),
        parseable: {
          ...parseableObj,
          validate: prop.validate,
        },
      };
    });
  });

const syncItemsToMathScope = (
  mathScope: AppMathScope,
  items: MathItemPatch[],
) => {
  const identifiedExpressions = getIdentifiedExpressions(items);
  mathScope.setExpressions(identifiedExpressions);
};

const removeItemsFromMathScope = (
  mathScope: AppMathScope,
  items: MathItem[],
) => {
  const identifiedExpressions = getIdentifiedExpressions(items);
  mathScope.deleteExpressions(identifiedExpressions.map(({ id }) => id));
};

export { syncItemsToMathScope, removeItemsFromMathScope };
