import type * as mjs from "mathjs";
import math from "@math3d/custom-mathjs";

import { checkGrammar } from "@math3d/math-grammar";
import { getDependencies } from "@math3d/mathjs-utils";
import {
  AnonMathNode,
  AssignmentError,
  UnmetDependencyError,
} from "@math3d/mathscope";
import { aggregate } from "@math3d/utils";
import invariant from "tiny-invariant";
import { getValidatedEvaluate } from "./evaluate";
import { bracketMessage, GrammarError, grammarMessage } from "./grammarError";
import { displayCall, displayName, labelled, latexSpan } from "./latexLabel";
import { lowerCases, PieceError } from "./rules/casesRule";
import { PRIME } from "./rules/primeRule";
import { ParameterErrors } from "./rules/validateParameters";
import { RESERVED_FUNCTIONS } from "./reservedNames";
import {
  IMathJsParser,
  MathJsRule,
  ParseValidate,
  ValidatedParseable,
  ValidatedParseableObjs,
  ParserRule,
  ParserRuleType,
  TextParserRule,
  TextRuleError,
  UNNAMED_FUNCTION,
} from "./interfaces";

type Definition = mjs.AssignmentNode | mjs.FunctionAssignmentNode;

/** Whether `tree` defines a plain name: `a = …` or `f(x) = …`, not `a[1] = …`. */
const isDefinition = (tree: mjs.MathNode): tree is Definition =>
  math.isFunctionAssignmentNode(tree) ||
  (math.isAssignmentNode(tree) && !tree.index);

const toMathNode = (
  mjsNode: mjs.MathNode,
  evaluate: AnonMathNode["evaluate"],
): AnonMathNode => {
  const node = {
    evaluate,
    dependencies: getDependencies(mjsNode),
    // Not part of mathscope's node: the rewritten expression. Specs assert on it.
    toString: () => mjsNode.toString(),
    ...(isDefinition(mjsNode) && { name: mjsNode.name }),
  };
  return node;
};

const bodyOf = (definition: Definition): mjs.MathNode =>
  math.isFunctionAssignmentNode(definition)
    ? definition.expr
    : definition.value;

/**
 * The error for a definition where a value belongs; `lhs` is the text to
 * remove, as a message writes it.
 */
const noDefinition = (lhs: string) =>
  new Error(`Remove "${lhs} =": this field can't define a name.`);
const INVALID_LHS = "Invalid left-hand side.";

const builtinNameError = (name: string) =>
  new AssignmentError(
    `${displayName(name)} is a built-in function; choose another name.`,
  );

/** The non-ASCII characters in `text`, each once, in order. */
const nonAsciiChars = (text: string): string[] => [
  ...new Set([...text].filter((c) => (c.codePointAt(0) ?? 0) > 127)),
];

const assertAscii = (text: string) => {
  // primeRule rejects these with a message of its own.
  const chars = nonAsciiChars(text).filter((c) => !PRIME.test(c));
  if (chars.length > 0) {
    throw new TextRuleError(
      `Math can't contain ${chars.map((c) => `"${c}"`).join(", ")}.`,
    );
  }
};

/** Text a user wrote assigns nothing: no definition, and no `v[1] = 5`. */
const assertNoAssignment = (tree: mjs.MathNode): void => {
  tree.traverse((node) => {
    if (math.isFunctionAssignmentNode(node)) {
      throw noDefinition(displayCall(node.name, node.params));
    }
    if (math.isAssignmentNode(node)) {
      const { object, index } = node;
      throw noDefinition(
        latexSpan(`${labelled(object)}${index ? labelled(index) : ""}`),
      );
    }
  });
};

const isBeforeMathjsRule = (rule: ParserRule): rule is TextParserRule => {
  if (rule.type === ParserRuleType.Text) return true;
  return false;
};

const isMathJsRule = (rule: ParserRule): rule is MathJsRule => {
  return rule.type === ParserRuleType.MathJs;
};

class DetailedAssignmentError extends Error {
  lhs?: Error;

  rhs?: Error;

  constructor(msg: string, { lhs, rhs }: { lhs?: Error; rhs?: Error }) {
    super(msg);
    this.lhs = lhs;
    this.rhs = rhs;
  }
}

/**
 * Parses math3d's stored expression shapes into mathscope nodes. README.md
 * lists the steps.
 */
class MathJsParser implements IMathJsParser {
  private rules: ParserRule[];

  constructor(rules: ParserRule[]) {
    this.rules = rules;
  }

  preprocess = (expression: string): string => {
    const textRules = this.rules.filter(isBeforeMathjsRule);
    const expressionFinal = textRules.reduce((text, rule) => {
      return rule.transform(text);
    }, expression);
    return expressionFinal;
  };

  /**
   * Text a user wrote is in the grammar for stored math (ADR-0014), and each
   * of its brackets has a partner. If a text rule rejects the text too, its
   * error is thrown: for `f'` it suggests `diff`, where the grammar has only a
   * position.
   */
  private assertGrammar = (text: string): void => {
    const check = checkGrammar(text);
    const message = check.ok
      ? bracketMessage(text)
      : grammarMessage(text, check);
    if (message === undefined) return;
    // At an environment the grammar's message is the one to show. A pasted
    // `\left\{\begin{array}…\right.` has a null delimiter too, whose message
    // says to delete a closing bracket that doesn't show.
    const atEnvironment = !check.ok && text.startsWith("\\begin", check.offset);
    // The rules are slow on text past a limit, and can overflow the stack.
    const isShort =
      check.ok || check.reason === "grammar" || check.reason === "non-ascii";
    if (isShort && !atEnvironment) {
      try {
        assertAscii(text);
        this.preprocess(text);
      } catch (err) {
        // Any other error is a rule tripping over the text, as fractionRule
        // does on `\frac{1}+2`: its message would mislead.
        if (err instanceof TextRuleError || err instanceof PieceError) {
          throw err;
        }
      }
    }
    throw new GrammarError(message);
  };

  private toTree = (text: string): mjs.MathNode => {
    assertAscii(text);
    const preprocessed = this.preprocess(text);
    try {
      return math.parse(preprocessed);
    } catch (err) {
      // The lowered conditional's syntax error points into text the user
      // never wrote. Each cell is parsed alone, for mathjs's message about
      // it, then in parentheses, as the conditional has it; the first that
      // fails throws naming its piece. If every cell parses, the error lies
      // outside the cases, and mathjs's own stands.
      lowerCases(text, (cell) => {
        math.parse(this.preprocess(cell));
        math.parse(this.preprocess(`(${cell})`));
      });
      throw err;
    }
  };

  /** Applies the tree rules to `tree`, as mathjs parsed it, and compiles it. */
  private build = (
    tree: mjs.MathNode,
    validate?: ParseValidate,
  ): readonly [AnonMathNode, mjs.MathNode] => {
    const mjsNode = this.rules
      .filter(isMathJsRule)
      .reduce((node, rule) => rule.transform(node), tree);
    const evaluate = getValidatedEvaluate(mjsNode, validate);
    return [toMathNode(mjsNode, evaluate), mjsNode];
  };

  /**
   * Each side is parsed in a definition of its own, so that an error names
   * the side it is on.
   */
  private parseAssignment = ({
    lhs,
    rhs,
    validate,
    appWritten,
    params: itemParams = [],
  }: Omit<ValidatedParseableObjs["assignment"], "type"> & {
    /** An item function's parameters: a user's text in a left side the app wrote. */
    params?: string[];
  }): readonly [AnonMathNode, mjs.MathNode] => {
    let lhsError: Error | undefined;
    let rhsError: Error | undefined;
    try {
      (appWritten ? itemParams : [lhs]).forEach(this.assertGrammar);
      const head = this.toTree(`${lhs} = 0`);
      // Exactly a name or `name(params)`: none of `lhs` is in the body.
      if (!isDefinition(head) || bodyOf(head).toString() !== "0") {
        throw new AssignmentError(INVALID_LHS);
      }
      const params = math.isFunctionAssignmentNode(head) ? head.params : [];
      // The app hands out `$` names; a user can't make one.
      if (
        !appWritten &&
        [head.name, ...params].some((n) => n.startsWith("$"))
      ) {
        throw new AssignmentError("Variable names may not start with $.");
      }
      if (RESERVED_FUNCTIONS.has(head.name)) {
        throw builtinNameError(head.name);
      }
      const paramErrors = Object.fromEntries(
        params.flatMap((p, i) =>
          RESERVED_FUNCTIONS.has(p) ? [[i, builtinNameError(p)]] : [],
        ),
      );
      const [paramError] = Object.values(paramErrors);
      if (paramError) {
        throw new ParameterErrors(paramError.message, paramErrors);
      }
      // A tree rule can reject a name mathjs accepts: `partial` alone.
      this.build(head);
    } catch (err) {
      lhsError =
        err instanceof AssignmentError
          ? err
          : new AssignmentError(
              err instanceof TextRuleError ? err.message : INVALID_LHS,
            );
    }
    try {
      if (appWritten !== "all") this.assertGrammar(rhs);
      const value = this.toTree(`x = ${rhs}`);
      // `x = 1; 2` parses as a block, not a definition.
      if (!math.isAssignmentNode(value)) {
        throw new Error("Invalid right-hand side.");
      }
      if (appWritten !== "all") {
        assertNoAssignment(value.value);
      }
      this.build(value);
    } catch (err) {
      invariant(err instanceof Error);
      rhsError = err;
    }
    if (lhsError || rhsError) {
      throw new DetailedAssignmentError("Invalid assignment", {
        lhs: lhsError,
        rhs: rhsError,
      });
    }
    return this.build(this.toTree(`${lhs}=${rhs}`), validate);
  };

  /**
   * An item function. The node has no name, so it is the expression's value
   * and nothing else can refer to it.
   */
  private parseItemFunction = ({
    params,
    rhs,
    validate,
  }: Omit<ValidatedParseableObjs["function"], "type">): readonly [
    AnonMathNode,
    mjs.MathNode,
  ] => {
    const lhs = `${UNNAMED_FUNCTION}(${params.join(",")})`;
    try {
      const [{ evaluate, dependencies }, mjsNode] = this.parseAssignment({
        lhs,
        rhs,
        validate,
        appWritten: "lhs",
        params,
      });
      return [{ evaluate, dependencies }, mjsNode];
    } catch (err) {
      // An item function's form shows a parameter's error on that parameter,
      // and no left side.
      if (err instanceof DetailedAssignmentError && err.lhs) {
        const paramErrors = this.nameErrors(params);
        if (Object.keys(paramErrors).length > 0) {
          err.lhs = new ParameterErrors(
            "Some parameter names are invalid.",
            paramErrors,
          );
        }
      }
      throw err;
    }
  };

  /** The `TextRuleError` of each parameter that has one, by index. */
  private nameErrors = (params: string[]): Record<number, Error> => {
    const errors: Record<number, Error> = {};
    params.forEach((param, i) => {
      try {
        this.assertGrammar(param);
        this.preprocess(param);
      } catch (err) {
        if (err instanceof TextRuleError) {
          errors[i] = err;
        }
      }
    });
    return errors;
  };

  private parseArray = ({
    items,
    validate,
  }: ValidatedParseableObjs["array"]): readonly [
    AnonMathNode,
    mjs.MathNode,
  ] => {
    const parsed = aggregate(items, (item) => {
      // An item is any shape but a definition.
      if (typeof item !== "string" && item.type === "assignment") {
        throw noDefinition(latexSpan(item.lhs));
      }
      return this.$parse(item);
    });
    const nodes = parsed.map((p) => p[0]);
    const mjsNodes = parsed.map((p) => p[1]);
    const mjsNode = new math.ArrayNode(mjsNodes);
    return [
      MathJsParser.aggregateNodes(nodes, mjsNode, validate),
      mjsNode,
    ] as const;
  };

  private $parse = (
    parseable: ValidatedParseable,
  ): readonly [AnonMathNode, mjs.MathNode] => {
    const parseableObj: ValidatedParseable =
      typeof parseable === "string"
        ? { expr: parseable, type: "expr" }
        : parseable;
    if (parseableObj.type === "assignment") {
      return this.parseAssignment(parseableObj);
    }
    if (parseableObj.type === "function") {
      return this.parseItemFunction(parseableObj);
    }
    if (parseableObj.type === "array") {
      return this.parseArray(parseableObj);
    }
    this.assertGrammar(parseableObj.expr);
    const tree = this.toTree(parseableObj.expr);
    // Before the tree rules: the derivative rule adds a definition of its own.
    assertNoAssignment(tree);
    return this.build(tree, parseableObj.validate);
  };

  parse: IMathJsParser["parse"] = (parseable) => {
    return this.$parse(parseable)[0];
  };

  private static aggregateNodes = (
    nodes: AnonMathNode[],
    mjsNode: mjs.ArrayNode,
    validate: NonNullable<ValidatedParseableObjs["array"]["validate"]> = (x) =>
      x,
  ): AnonMathNode => {
    const evaluate: AnonMathNode["evaluate"] = (scope) => {
      const result = aggregate(nodes, (node) => node.evaluate(scope));
      return validate(result, mjsNode);
    };
    const dependencies = new Set(
      nodes.flatMap((node) => [...node.dependencies]),
    );

    // Each item's error lists only the undefined names it reads, so the error
    // sits on that item.
    const unmetError = (names: string[]) =>
      new AggregateError(
        nodes.map((node) => {
          const mine = names.filter((name) => node.dependencies.has(name));
          return mine.length > 0
            ? new UnmetDependencyError(mine, displayName)
            : undefined;
        }),
      );

    return { evaluate, dependencies, unmetError };
  };
}

export default MathJsParser;
export { DetailedAssignmentError, nonAsciiChars };
