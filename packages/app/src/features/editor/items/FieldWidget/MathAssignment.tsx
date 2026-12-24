import classNames from "classnames";
import React, { useCallback } from "react";
import { OnMathFieldChange } from "@/ui/MathLive";
import SmallMathField from "@/ui/SmallMathField";
import { countGrammarBreach } from "@/services/sentry";
import { ParseableObjs, DetailedAssignmentError } from "@math3d/parser";
import { round } from "lodash-es";

import u from "@/util/styles/utils.module.css";
import ReadonlyMathField from "./ReadonlyMathField";
import type { IWidgetProps, WidgetChangeEvent } from "./types";
import ErrorTooltip from "./ErrorTooltip";
import style from "./widget.module.css";

type ExtraProps = {
  /** On the left-hand side's math-field. */
  lhsClassName?: string;
  /** On the right-hand side's math-field. */
  rhsClassName?: string;
  /** On the element wrapping the left-hand field: the row's flex item. */
  lhsWrapperClassName?: string;
  /** On the element wrapping the right-hand field: the row's flex item. */
  rhsWrapperClassName?: string;
  separatorClassName?: string;
  numDecimalDigits?: number;
};

const formatted = (x: string, numDecimalDigits?: number) => {
  const xNum = Number(x);
  // Number("") is 0, so check for empty input separately.
  if (numDecimalDigits === undefined || !x.trim() || Number.isNaN(xNum)) {
    return x;
  }
  const prefix = x.trim().startsWith("+") ? "+" : "";
  return prefix + round(xNum, numDecimalDigits).toString();
};

type MathAssignmentProps = IWidgetProps<ParseableObjs["assignment"]> &
  ExtraProps;

const extractErrors = (err: Error | undefined) => {
  if (!err) {
    return { lhs: undefined, rhs: undefined };
  }
  if (err instanceof DetailedAssignmentError) {
    return { lhs: err.lhs, rhs: err.rhs };
  }
  return { lhs: undefined, rhs: err };
};

const MathAssignment: React.FC<MathAssignmentProps> = (props) => {
  const {
    onChange,
    name,
    value,
    error,
    label,
    className,
    lhsClassName,
    rhsClassName,
    lhsWrapperClassName,
    rhsWrapperClassName,
    separatorClassName,
    itemId,
    numDecimalDigits,
    ...others
  } = props;
  const onChangeLHS: OnMathFieldChange = useCallback(
    (e) => {
      const event: WidgetChangeEvent<ParseableObjs["assignment"]> = {
        name,
        value: { ...value, lhs: e.target.value },
        oldValue: value,
      };
      onChange(event);
    },
    [onChange, name, value],
  );
  const onChangeRHS: OnMathFieldChange = useCallback(
    (e) => {
      const event: WidgetChangeEvent<ParseableObjs["assignment"]> = {
        name,
        value: { ...value, rhs: e.target.value },
        oldValue: value,
      };
      onChange(event);
    },
    [value, onChange, name],
  );
  const errors = extractErrors(error);

  const lhsLabel = `${label} (left-hand side)`;
  const rhsLabel = `${label} (right-hand side)`;
  return (
    <div {...others} className={classNames(className, u.dFlex)}>
      <ErrorTooltip error={errors.lhs} className={lhsWrapperClassName}>
        <SmallMathField
          aria-label={lhsLabel}
          className={classNames(
            style["field-widget-input"],
            { [style["has-error"]]: !!errors.lhs },
            lhsClassName,
          )}
          onChange={onChangeLHS}
          onGrammarBreach={countGrammarBreach}
          value={value.lhs}
        />
      </ErrorTooltip>
      {/** Wrapper div similar to ErrorTooltips */}
      <div>
        <ReadonlyMathField className={separatorClassName} value="=" />
      </div>
      <ErrorTooltip error={errors.rhs} className={rhsWrapperClassName}>
        <SmallMathField
          aria-label={rhsLabel}
          className={classNames(
            style["field-widget-input"],
            { [style["has-error"]]: !!errors.rhs },
            rhsClassName,
          )}
          onChange={onChangeRHS}
          onGrammarBreach={countGrammarBreach}
          value={formatted(value.rhs, numDecimalDigits)}
        />
      </ErrorTooltip>
    </div>
  );
};

export default MathAssignment;
