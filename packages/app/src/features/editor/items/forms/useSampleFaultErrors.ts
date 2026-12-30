import { useMemo } from "react";
import type { MathItem } from "@math3d/mathitem-configs";
import { latexLabel, latexParser, latexSpan } from "@math3d/parser";
import type { ParseableArray } from "@math3d/parser";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathResults } from "@/store/scene/evaluation/mathScope";
import type { SampleFault } from "@math3d/validators";
import { useSampleFaults } from "@/store/scene/evaluation/sampleFaults";

const formatArg = (arg: unknown) =>
  typeof arg === "number" ? String(Number(arg.toPrecision(3))) : String(arg);

/**
 * The label of the name a stored parameter writes. While the parameter is half
 * typed (`t_{}`), the function and its fault are the last ones that parsed, so
 * the stored text stands in.
 */
const paramLabel = (param: string): string => {
  try {
    return latexLabel(latexParser.preprocess(param).trim());
  } catch {
    return param;
  }
};

/**
 * The error to show for `fault` on the field of a function with these stored
 * `params`: `At \(t\) = 0.31: …`, each parameter as the label of its name.
 */
export const sampleFaultError = (
  fault: SampleFault,
  params: readonly string[],
): Error => {
  const labels = params.map(paramLabel);
  const values = params.map((_, i) => formatArg(fault.args[i])).join(", ");
  const at =
    params.length === 1
      ? `${latexSpan(labels[0])} = ${values}`
      : `${latexSpan(`(${labels.join(", ")})`)} = (${values})`;
  return new Error(`At ${at}: ${fault.error.message}`);
};

/** The parameter names of a stored item function; none for any other value. */
const paramsOf = (stored: unknown): string[] | undefined =>
  typeof stored === "object" && stored !== null && "params" in stored
    ? (stored.params as string[])
    : undefined;

/**
 * For each of `item`'s function properties in `names`, the error to show for
 * its sample fault, if it has one. `names` must keep its identity.
 */
export const useSampleFaultErrors = <K extends string>(
  item: MathItem,
  names: readonly K[],
): Partial<Record<K, Error>> => {
  const scope = useMathScope();
  const results = useMathResults(scope, item.id, names);
  const faults = useSampleFaults(names.map((name) => results[name]));
  const { properties } = item;
  return useMemo(() => {
    const errors: Partial<Record<K, Error>> = {};
    names.forEach((name, i) => {
      const fault = faults[i];
      const params = paramsOf(Reflect.get(properties, name));
      if (fault && params) errors[name] = sampleFaultError(fault, params);
    });
    return errors;
  }, [names, faults, properties]);
};

const DOMAIN = ["domain"] as const;
const NO_FUNCTIONS: unknown[] = [];

/**
 * The error to show for the sample faults of the range functions in `item`'s
 * `domain`: an `AggregateError` with each range's error at its index.
 * `undefined` when there are none, as for a domain of plain ranges.
 */
export const useDomainFaultError = (item: {
  id: string;
  properties: { domain: ParseableArray };
}): AggregateError | undefined => {
  const scope = useMathScope();
  const { domain } = useMathResults(scope, item.id, DOMAIN);
  const { value: ranges, order } =
    (domain as { value?: unknown[]; order?: number[] } | undefined) ?? {};
  const faults = useSampleFaults(ranges ?? NO_FUNCTIONS);
  const { items } = item.properties.domain;
  const constant = order?.[0];
  return useMemo(() => {
    if (!faults.some(Boolean)) return undefined;
    return new AggregateError(
      faults.map((fault, i) => {
        const params = paramsOf(items[i]);
        if (!fault || !params) return undefined;
        // The other parameter doesn't change this range, so a surface
        // samples it once, at a stand-in for that parameter.
        return i === constant ? fault.error : sampleFaultError(fault, params);
      }),
    );
  }, [faults, items, constant]);
};
