import {
  MathItem,
  mathItemConfigs as configs,
  MathItemType as MIT,
  WidgetType,
} from "@math3d/mathitem-configs";
import React, { useMemo } from "react";

import * as u from "@/util/styles/utils.module.css";
import FieldWidget from "@/features/editor/items/FieldWidget";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathErrors } from "@/store/scene/evaluation/mathScope";
import ItemTemplate from "@/features/editor/items/templates/ItemTemplate";
import { DomainForm, useExpressionsAndParameters } from "./expressionHelpers";
import type { ExpressionProps } from "./expressionHelpers";
import {
  useDomainFaultError,
  useSampleFaultErrors,
} from "./useSampleFaultErrors";

interface GenericRangedMathItemFormProps<T extends MIT> {
  item: MathItem<T>;
  exprNames: readonly (keyof MathItem<T>["properties"] & string)[];
  children?: React.FC<ExpressionProps>;
  domainFunctions?: boolean;
}

type RangedMathItemFormProps =
  | GenericRangedMathItemFormProps<MIT.ParametricCurve>
  | GenericRangedMathItemFormProps<MIT.ParametricSurface>
  | GenericRangedMathItemFormProps<MIT.ExplicitSurface>
  | GenericRangedMathItemFormProps<MIT.ExplicitSurfacePolar>
  | GenericRangedMathItemFormProps<MIT.VectorField>
  | GenericRangedMathItemFormProps<MIT.ImplicitSurface>;

const RangedMathItemForm = ({
  item,
  exprNames,
  children: Children,
}: RangedMathItemFormProps) => {
  const config = configs[item.type];
  const properties: Record<string, { label: string }> = config.properties;
  const { domain } = item.properties;
  const numParams = domain.items.length;
  const mathScope = useMathScope();
  const errorNames = useMemo(() => [...exprNames, "domain"], [exprNames]);
  const errors = useMathErrors(mathScope, item.id, errorNames);
  const faults = useSampleFaultErrors(item, exprNames);
  const domainFault = useDomainFaultError(item);
  // An error wins: while it shows, the fault belongs to the last function
  // that parsed.
  const shown = useMemo(() => ({ ...faults, ...errors }), [faults, errors]);
  const exprProps = useExpressionsAndParameters(
    item,
    exprNames,
    numParams,
    shown,
  );
  const { functions, handlers, errors: functionErrors } = exprProps;

  return (
    <ItemTemplate item={item} config={config}>
      {Children ? (
        <Children
          functions={functions}
          handlers={handlers}
          errors={functionErrors}
        />
      ) : (
        <FieldWidget
          widget={WidgetType.MathValue}
          className={u.dBlock}
          label={properties[exprNames[0]].label}
          name={exprNames[0]}
          error={functionErrors[0].rhs}
          value={functions[0].rhs}
          onChange={handlers.rhs[0]}
        />
      )}
      <DomainForm
        item={item}
        exprProps={exprProps}
        domainError={errors.domain ?? domainFault}
      />
    </ItemTemplate>
  );
};

export default RangedMathItemForm;
