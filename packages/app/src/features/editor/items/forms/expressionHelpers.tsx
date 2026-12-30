import { MathItem, WidgetType } from "@math3d/mathitem-configs";
import React, { useCallback, useMemo } from "react";
import {
  Parseable,
  ParseableObjs,
  ParseableArray,
  ParameterErrors,
  DetailedAssignmentError,
} from "@math3d/parser";

import invariant from "tiny-invariant";
import ordinal from "@/util/ordinal";
import u from "@/util/styles/utils.module.css";
import classNames from "classnames";
import StaticMath from "@/features/editor/items/FieldWidget/StaticMath";
import {
  OnWidgetChange,
  WidgetChangeEvent,
} from "@/features/editor/items/FieldWidget/types";
import FieldWidget, {
  useOnWidgetChange,
  usePatchPropertyOnChange,
} from "@/features/editor/items/FieldWidget";
import styles from "./ItemForms.module.css";

interface ParameterContainerProps {
  children: React.ReactNode;
}
const ParameterContainer: React.FC<ParameterContainerProps> = ({
  children,
}) => {
  return <div className={styles.parameters}>{children}</div>;
};

interface ParameterFormProps {
  nameInput: React.ReactNode;
  rangeInput: React.ReactNode;
}

const ParameterForm: React.FC<ParameterFormProps> = (props) => {
  return (
    <>
      {props.nameInput}
      <StaticMath value="\in" />
      <div className={u.dFlex}>{props.rangeInput}</div>
    </>
  );
};

/**
 * Stands in for a parameter with no name yet, so that a surface's ranges keep
 * their argument count and still evaluate. The `$` keeps it from matching a
 * name the user gives; a bare `_` is outside the grammar for stored math.
 */
const UNNAMED_PARAM = String.raw`\$unnamed`;

type HasDomain = {
  properties: {
    domain: ParseableArray<ParseableObjs["function"] | ParseableObjs["expr"]>;
  };
};

interface DomainFormProps {
  item: MathItem & HasDomain;
  domainError?: Error;
  exprProps: ExpressionProps;
}
const DomainForm: React.FC<DomainFormProps> = ({
  item,
  exprProps,
  domainError,
}) => {
  const { domain } = item.properties;

  invariant(
    domain.items.every((x) => x.type === "expr" || x.type === "function"),
    "Domain must be a list of expressions or item functions",
  );

  const patchProperty = usePatchPropertyOnChange(item);
  const { functions, errors: functionErrors, handlers } = exprProps;
  const domainValueHandlers: OnWidgetChange<string>[] = useMemo(() => {
    return domain.items.map((paramDomain, i) => {
      const f: OnWidgetChange<string> = (e) => {
        const event = { ...e, name: "domain" };
        const subpath =
          paramDomain.type === "function"
            ? `items/${i}/rhs`
            : `items/${i}/expr`;
        patchProperty(event, subpath);
      };
      return f;
    });
  }, [domain, patchProperty]);
  return (
    <ParameterContainer>
      {domain.items.map((paramDomain, i) => {
        /**
         * The domain property is an array for functions.
         * The UI displays each item in the array with separate LHS and RHS fields.
         * If the domain property has error, extract the relevant error (if there is one)
         * for the RHS of each domain dimension.
         */
        const getDomainIndexRhsError = (
          err: Error | undefined,
          domainIndex: number,
        ) => {
          if (!err) return undefined;
          if (!(err instanceof AggregateError)) return err;
          const indexError = (err.errors as (Error | undefined)[])[domainIndex];
          if (indexError instanceof DetailedAssignmentError)
            return indexError.rhs;
          return indexError;
        };

        return (
          <ParameterForm
            // it's fine, these are not re-orderable
            // eslint-disable-next-line @eslint-react/no-array-index-key
            key={`param-${i}`}
            nameInput={
              <FieldWidget
                className={classNames(styles["param-input"])}
                widget={WidgetType.MathValue}
                error={functionErrors[0].paramErrors?.[i]}
                label={`Name for ${ordinal(i + 1)} parameter`}
                name={`${ordinal(i + 1)}-parameter-name`}
                value={functions[0].params[i]}
                onChange={handlers.param[i]}
              />
            }
            rangeInput={
              <FieldWidget
                className={styles["param-input"]}
                widget={WidgetType.MathValue}
                label={`Domain for ${ordinal(i + 1)} parameter`}
                name={`${ordinal(i + 1)}-parameter-value`}
                error={getDomainIndexRhsError(domainError, i)}
                value={
                  paramDomain.type === "function"
                    ? paramDomain.rhs
                    : paramDomain.expr
                }
                onChange={domainValueHandlers[i]}
              />
            }
          />
        );
      })}
    </ParameterContainer>
  );
};

type ExpressionProps = {
  /**
   * The item functions.
   */
  functions: ParseableObjs["function"][];
  /**
   * Arrays of widget change handlers.
   *  - One `rhs` handler for each expression name
   *  - One `param` handler for each parameter name in the expression LHS
   */
  handlers: {
    rhs: OnWidgetChange<string>[];
    param: OnWidgetChange<string>[];
  };
  /**
   * One error object for each exprName
   */
  errors: {
    rhs?: Error;
    lhs?: Error;
    paramErrors?: Record<number, Error>;
  }[];
};

/**
 * Several math items include properties whose values should be
 * parseable as functions, e.g., an "expr" property with value
 * `"f(x, y) = x^2 + y^2"`.
 *
 * We'd like a UI that:
 *  - displays only the right-hand-side
 *  - allows editing the parameter names (e.g., change x, y to x1, x2)
 *  - shows "expr" errors at the appropriate input (parameter name or RHS value)
 *
 * This hook provides callbacks and data to assist with this.
 */
const useExpressionsAndParameters = (
  item: MathItem & HasDomain,
  /**
   * The names of the function-parseable math properties. If multiple are
   * provided, they should have the same LHS.
   *
   * @examples
   *  - ["expr"] for ParametricCurve, etc
   *  - ["lhs", "rhs"] for implicit surfaces
   */
  exprNames: readonly string[],
  numParams: number,
  errors: Partial<Record<string, Error>>,
): ExpressionProps => {
  const onWidgetChange = useOnWidgetChange(item);

  const functions: ParseableObjs["function"][] = useMemo(() => {
    const properties = item.properties as unknown as Partial<
      Record<string, Parseable>
    >;
    return exprNames.map((name) => {
      const expr = properties[name];
      invariant(
        typeof expr === "object" && expr.type === "function",
        "Expected type: function",
      );
      return expr;
    });
  }, [exprNames, item.properties]);
  const { domain } = item.properties;

  const updateExpr = useCallback(
    (newFunction: ParseableObjs["function"], propName: string) => {
      const event: WidgetChangeEvent<ParseableObjs["function"]> = {
        name: propName,
        value: newFunction,
      };
      onWidgetChange(event);
    },
    [onWidgetChange],
  );

  const updateDomains = useCallback(
    (newParameters: string[]) => {
      const event: WidgetChangeEvent<ParseableObjs["array"]> = {
        name: "domain",
        value: {
          items: domain.items.map((pd, i) => {
            return pd.type === "expr"
              ? pd
              : {
                  type: "function",
                  params: newParameters
                    .filter((p, k) => k !== i)
                    .map((p) => (p.trim() === "" ? UNNAMED_PARAM : p)),
                  rhs: pd.rhs,
                };
          }),
          type: "array",
        },
      };
      onWidgetChange(event);
    },
    [domain.items, onWidgetChange],
  );

  const handlers = useMemo(() => {
    const rhs: OnWidgetChange<string>[] = exprNames.map((name, i) => {
      const handler: OnWidgetChange<string> = (e) => {
        const newFunction = { ...functions[i], rhs: e.value };
        updateExpr(newFunction, name);
      };
      return handler;
    });
    const param: OnWidgetChange<string>[] = Array(numParams)
      .fill(null)
      .map((_null, handlerIndex) => {
        const handler: OnWidgetChange<string> = (e) => {
          functions.forEach((expr, i) => {
            const newParams = [...expr.params];
            // The parser can't reject a `$` parameter: a color function's stand-ins are `$` parameters.
            newParams[handlerIndex] = e.value.replaceAll(/[,=]|\\\$/g, "");
            const newFunction = { ...expr, params: newParams };
            updateExpr(newFunction, exprNames[i]);
            updateDomains(newParams);
          });
        };
        return handler;
      });
    return { rhs, param };
  }, [functions, exprNames, numParams, updateExpr, updateDomains]);

  const errs = useMemo(
    () =>
      exprNames.map((exprName) => {
        const err = errors[exprName];
        if (!err) return {};
        if (err instanceof DetailedAssignmentError) {
          const { lhs, rhs } = err;
          const paramErrors =
            lhs instanceof ParameterErrors ? lhs.paramErrors : {};
          return { lhs, rhs, paramErrors };
        }
        if (err instanceof DetailedAssignmentError) return err;
        return { rhs: err };
      }),
    [exprNames, errors],
  );

  return { handlers, errors: errs, functions };
};

export {
  DomainForm,
  ParameterContainer,
  ParameterForm,
  useExpressionsAndParameters,
};
export type { ExpressionProps };
