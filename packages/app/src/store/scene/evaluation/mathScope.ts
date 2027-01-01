import {
  ClampedError,
  EvaluatedProperties,
  MathGraphic,
  MathItem,
  MathItemConfig,
  MathItemType,
  PropertyConfig,
  WidgetType,
} from "@math3d/mathitem-configs";
import { filter as collectionFilter, pickBy } from "lodash-es";
import { useCallback, useEffect, useMemo, useState } from "react";
import { OnChangeListener } from "@math3d/mathscope";
import { AppMathScope, AppParseable } from "@/store/scene/state/interfaces";
import { visibilityMode } from "@/store/scene/state/util";
import { useAppSelector } from "@/store/hooks";
import { hiddenFolderOf } from "@/store/scene/state/selectors";

type EvaluationResultsSlice<K extends string> = Partial<Record<K, unknown>>;
type EvaluationErrorsSlice<K extends string> = Partial<Record<K, Error>>;

const extractResults = <K extends string>(
  scope: AppMathScope,
  ids: Record<K, string>,
): EvaluationResultsSlice<K> => {
  const newResult: EvaluationResultsSlice<K> = {};
  (Object.keys(ids) as K[]).forEach((name) => {
    const id = ids[name];
    if (scope.results.has(id)) {
      newResult[name] = scope.results.get(id);
    } else {
      const error = scope.errors.get(id);
      if (error instanceof ClampedError) newResult[name] = error.value;
    }
  });
  return newResult;
};

const extractErrors = <K extends string>(
  scope: AppMathScope,
  ids: Record<K, string>,
): EvaluationErrorsSlice<K> => {
  const newErrors: EvaluationErrorsSlice<K> = {};
  (Object.keys(ids) as K[]).forEach((name) => {
    const id = ids[name];
    if (scope.errors.has(id)) {
      newErrors[name] = scope.errors.get(id);
    }
  });
  return newErrors;
};

export const mathScopeId = (itemId: string, propName: string) =>
  `${itemId}-${propName}`;

const useMathResults = <K extends string>(
  scope: AppMathScope,
  idPrefix: string,
  names: readonly K[],
): EvaluationResultsSlice<K> => {
  const [resultsSlice, setResults] = useState<EvaluationResultsSlice<K>>({});

  const ids = useMemo(() => {
    const entries = names.map((name) => [name, mathScopeId(idPrefix, name)]);
    return Object.fromEntries(entries) as Record<K, string>;
  }, [idPrefix, names]);

  const onChange = useCallback<OnChangeListener<AppParseable>>(
    (event) => {
      const { mathScope } = event.detail;
      const { results, errors } = event.detail.changes;
      // A ClampedError's value changes with only its error touched.
      const touched = (name: K) =>
        results.touched.has(ids[name]) || errors.touched.has(ids[name]);
      if (names.some(touched)) {
        const patch = pickBy(
          extractResults(mathScope, ids),
          (value) => value !== undefined,
        );
        // Errors are new objects at each evaluation: keep current when nothing
        // changed, or a field erroring under an animating slider re-renders
        // every frame.
        setResults((current) =>
          Object.entries(patch).every(([name, value]) =>
            Object.is(current[name as K], value),
          )
            ? current
            : { ...current, ...patch },
        );
      }
    },
    [ids, names],
  );

  useEffect(() => {
    setResults(extractResults(scope, ids));
    scope.addEventListener("change", onChange);
    return () => {
      scope.removeEventListener("change", onChange);
    };
  }, [scope, ids, onChange]);

  return resultsSlice;
};

const useMathItemResults = <
  I extends MathItem,
  K extends string & keyof EvaluatedProperties[I["type"]],
>(
  scope: AppMathScope,
  item: I,
  names: readonly K[],
) => {
  const idPrefix = item.id;
  return useMathResults(scope, idPrefix, names) as Partial<
    Pick<EvaluatedProperties[I["type"]], K>
  >;
};

/**
 * Whether `item` itself is on; its folder can still hide it. Unless it follows
 * its `calculatedVisibility` (a blank one counts as not following; see
 * `visibilityMode`), `visible` decides.
 * An item that follows an expression with an error is on, even over a stale
 * result: `useMathResults` keeps the last good value.
 */
export const ownVisibility = (
  item: MathGraphic,
  calculatedVisibility: unknown,
  calculatedVisibilityError: Error | undefined,
): boolean => {
  if (visibilityMode(item.properties) !== "following") {
    return item.properties.visible;
  }
  return calculatedVisibilityError !== undefined || !!calculatedVisibility;
};

const useMathErrors = <K extends string>(
  scope: AppMathScope,
  idPrefix: string,
  names: readonly K[],
): EvaluationErrorsSlice<K> => {
  const [errorsSlice, setErrors] = useState<EvaluationErrorsSlice<K>>({});

  const ids = useMemo(() => {
    const entries = names.map((name) => [name, mathScopeId(idPrefix, name)]);
    return Object.fromEntries(entries) as Record<K, string>;
  }, [idPrefix, names]);

  const onChange = useCallback<OnChangeListener<AppParseable>>(
    (event) => {
      const { mathScope } = event.detail;
      const { errors } = event.detail.changes;
      if (names.some((name) => errors.touched.has(ids[name]))) {
        setErrors(extractErrors(mathScope, ids));
      }
    },
    [ids, names],
  );

  useEffect(() => {
    setErrors(extractErrors(scope, ids));
    scope.addEventListener("change", onChange);
    return () => {
      scope.removeEventListener("change", onChange);
    };
  }, [scope, ids, onChange]);

  return errorsSlice;
};

const CALCULATED_VIS = ["calculatedVisibility"] as const;
/**
 * Whether `item` is on (`ownVisibility`), the id of the hidden folder it is
 * in, if any, and whether it is drawn: on, and not in a hidden folder.
 */
const useVisibility = (mathScope: AppMathScope, item: MathGraphic) => {
  const { calculatedVisibility } = useMathItemResults(
    mathScope,
    item,
    CALCULATED_VIS,
  );
  const errors = useMathErrors(mathScope, item.id, CALCULATED_VIS);
  const isOn = ownVisibility(
    item,
    calculatedVisibility,
    errors.calculatedVisibility,
  );
  const hiddenFolderId = useAppSelector(hiddenFolderOf(item.id));
  return {
    isOn,
    hiddenFolderId,
    isDrawn: isOn && hiddenFolderId === undefined,
  };
};

/** Whether `item` is drawn. */
const useFinalVisibility = (mathScope: AppMathScope, item: MathGraphic) =>
  useVisibility(mathScope, item).isDrawn;

const MATH_WIDGETS = new Set([
  WidgetType.MathValue,
  WidgetType.MathAssignment,
  WidgetType.MathBoolean,
]);

const getMathProperties = <T extends MathItemType>(
  config: MathItemConfig<T>,
): PropertyConfig<string, unknown>[] =>
  collectionFilter(config.properties, (p) => MATH_WIDGETS.has(p.widget));

export {
  getMathProperties,
  useMathErrors,
  useMathResults,
  useMathItemResults,
  useFinalVisibility,
  useVisibility,
};
