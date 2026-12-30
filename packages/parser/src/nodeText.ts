import type { AnonMathNode } from "@math3d/mathscope";

/** The node of a single expression, not of an array or an item function. */
export type ExpressionNode = AnonMathNode & {
  /** The rewritten expression, as mathjs writes it. */
  text: () => string;
};

const isExpressionNode = (node: AnonMathNode): node is ExpressionNode =>
  "text" in node;

/** The rewritten expression `node` evaluates, as mathjs writes it. */
const nodeText = (node: AnonMathNode): string => {
  if (!isExpressionNode(node)) {
    throw new Error("The node is not a single expression's.");
  }
  return node.text();
};

export default nodeText;
