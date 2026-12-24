import type * as mjs from "mathjs";

import type { Parse } from "@math3d/mathscope";

// A parse-time validator. It runs the evaluated result through a check that
// throws on invalid input and otherwise returns the (possibly narrowed) value.
// Sourced from a math-item property config (`Validate<V>` in mathitem-configs,
// where the return is pinned to the property's EvaluatedProperties type) and
// attached to a parseable at sync time by syncMathScope — it is NOT part of the
// serialized item shape. Named `ParseValidate` to distinguish it from the
// stronger, generic `Validate<V>` in mathitem-configs. Return is `unknown`
// because the value flows on as the node's evaluated result.
type ParseValidate = (evaluated: unknown, parsed: mjs.MathNode) => unknown;
type ArrayValidate = (evaluated: unknown[], node: mjs.ArrayNode) => unknown;

// --- Serializable parseable shapes (the stored/wire form; no validators). ---
// These mirror the generated v1 client's value models, so the math-item
// property types that reference them stay structurally equal to the backend.
type ParseableObjs = {
  expr: {
    type: "expr";
    expr: string;
  };
  assignment: {
    type: "assignment";
    lhs: string;
    rhs: string;
  };
  function: {
    type: "function";
    params: string[];
    rhs: string;
  };
  array: {
    type: "array";
    items: Parseable[];
  };
};

type ParseableObj = ParseableObjs[keyof ParseableObjs];
type Parseable = string | ParseableObj;
type ParseableArray<I extends Parseable = Parseable> = Omit<
  ParseableObjs["array"],
  "items"
> & {
  items: I[];
};

// --- Parse-time shapes: the stored shapes plus members the app adds and
// never stores. Only the top-level parseable of a property carries
// `validate`; an array's `items` do not. ---
type ValidatedParseableObjs = {
  expr: ParseableObjs["expr"] & { validate?: ParseValidate };
  assignment: ParseableObjs["assignment"] & {
    validate?: ParseValidate;
    /**
     * Which side skips the checks on user text: the left ("lhs") or both
     * ("all"). An item function's left side is "lhs", though its
     * parameters are still checked against the grammar for stored math.
     */
    appWritten?: "lhs" | "all";
  };
  function: ParseableObjs["function"] & {
    validate?: ParseValidate;
  };
  array: ParseableObjs["array"] & { validate?: ArrayValidate };
};
type ValidatedParseableObj =
  ValidatedParseableObjs[keyof ValidatedParseableObjs];
type ValidatedParseable = string | ValidatedParseableObj;

enum ParserRuleType {
  MathJs = "mathjs",
  Text = "text",
  TextRegexp = "text-regexp",
}

interface TextParserRule {
  type: ParserRuleType.Text;
  transform: (text: string) => string;
}

interface MathJsRule {
  type: ParserRuleType.MathJs;
  transform: (node: mjs.MathNode) => mjs.MathNode;
}

type ParserRule = TextParserRule | MathJsRule;

interface IMathJsParser {
  preprocess: (text: string) => string;
  parse: Parse<ValidatedParseable>;
}

/**
 * The name every unnamed function is built under: an item function, and the
 * function `diff` differentiates. mathjs puts a function's name in its body's
 * scope, so this must be a name user text can't read.
 */
const UNNAMED_FUNCTION = "$$f";

/**
 * An error whose message shows as written, on a definition's left side or an
 * item function's parameter too.
 */
class TextRuleError extends Error {}

export { ParserRuleType, TextRuleError, UNNAMED_FUNCTION };
export type {
  Parseable,
  ParseableObjs,
  ParseableArray,
  ValidatedParseable,
  ValidatedParseableObjs,
  IMathJsParser,
  MathJsRule,
  ParserRule,
  TextParserRule,
  ParseValidate,
};
