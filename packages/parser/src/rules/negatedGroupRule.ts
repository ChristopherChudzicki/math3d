import { ParserRuleType, TextParserRule } from "../interfaces";

// A number as mathjs reads one: `2`, `2.`, `9.81`, `.5`, `1e-3`. A `.` before
// `/`, `*` or `^` is an element-wise operator.
const NUMBER = String.raw`(?:\d+(?:\.(?![/*^]))?\d*|\.\d+)(?:[eE][+-]?\d+)?`;
const NUMBER_AFTER_GROUP = new RegExp(String.raw`\)( *)(${NUMBER})`, "g");
const NUMBER_AT = new RegExp(NUMBER, "y");

// After one of these, a sign is taken as binary: `x - (1)2`.
const OPERAND_END = /[\w$.)\]!'%]/;

// Operator words. A sign after one is unary: `x and -(1)2`.
const OPERATOR_WORD = /(?:^|[^\w$])(?:and|or|xor|not|mod|to|in)$/;

const skipSpaces = (text: string, from: number) => {
  let i = from;
  while (i >= 0 && text[i] === " ") i -= 1;
  return i;
};

const skipSpacesForward = (text: string, from: number) => {
  let i = from;
  while (text[i] === " ") i += 1;
  return i;
};

/** The end of the number starting at `at`, or -1 if none starts there. */
const numberEnd = (text: string, at: number) => {
  NUMBER_AT.lastIndex = at;
  return NUMBER_AT.test(text) ? NUMBER_AT.lastIndex : -1;
};

/**
 * Whether parentheses would change what mathjs makes of the text after the
 * number: a second number (`-(1)2 3`), or `/`, a number and a name or `(`
 * (`-(1)3/4x`).
 */
const needsBareNumber = (text: string, end: number): boolean => {
  const i = skipSpacesForward(text, end);
  if (numberEnd(text, i) >= 0) return true;
  if (text[i] !== "/") return false;
  const after = numberEnd(text, skipSpacesForward(text, i + 1));
  if (after < 0) return false;
  return /[A-Za-z_$(]/.test(text[skipSpacesForward(text, after)] ?? "");
};

/** Whether the group ending at `close`, a call or a parenthesis, has a unary sign. */
const isNegatedGroup = (text: string, close: number): boolean => {
  let depth = 0;
  let i = close;
  for (; i >= 0; i -= 1) {
    if (text[i] === ")") depth += 1;
    if (text[i] === "(") depth -= 1;
    if (depth === 0) break;
  }
  // mathjs reads `cos (t)` as a call, as it does `cos(t)`.
  const nameEnd = skipSpaces(text, i - 1);
  i = nameEnd;
  while (i >= 0 && /[\w$]/.test(text[i])) i -= 1;
  // `2(1)` and `2x(1)`: a number before the group.
  if (i < nameEnd && /\d/.test(text[i + 1])) return false;
  i = skipSpaces(text, i);
  if (text[i] !== "-" && text[i] !== "+") return false;
  i = skipSpaces(text, i - 1);
  return (
    i < 0 ||
    !OPERAND_END.test(text[i]) ||
    OPERATOR_WORD.test(text.slice(0, i + 1))
  );
};

/**
 * mathjs takes a number right after a group as a factor, `(1)2`, but not
 * after an operator node such as `-(1)`, so `-(1)2` errors. A number in
 * parentheses is a factor there too. Writing `*` instead would bind looser
 * than the implicit product: `1/-\frac{1}{2}3` would no longer divide by it.
 */
const negatedGroupRule: TextParserRule = {
  type: ParserRuleType.Text,
  transform: (text) =>
    text.replace(NUMBER_AFTER_GROUP, (match, space, num, offset: number) =>
      isNegatedGroup(text, offset) &&
      !needsBareNumber(text, offset + match.length)
        ? `)${space}(${num})`
        : match,
    ),
};

export default negatedGroupRule;
