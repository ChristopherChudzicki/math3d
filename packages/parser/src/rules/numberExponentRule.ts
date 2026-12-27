import { TextRuleError } from "../interfaces";
import RegexpParserRule from "./RegexpParserRule";

/**
 * `2e+1` errors: mathjs reads it as 20, silently, where 2·e+1 is as likely to be
 * meant. Temporary: it goes once "e" is always a name. Left alone: two digits
 * and "e-", since stored scenes hold computer-written numbers such as
 * `1.00000000e+00` and `4e-5`; and a name such as `x2e`.
 */
const numberExponentRule = new RegexpParserRule(
  /(?<![\p{L}\p{N}_$.])(\d+\.?\d*|\.\d+)([eE])\+(\d)(?!\d)/gu,
  ([written, number, e, digit]) => {
    throw new TextRuleError(
      `"${written}" could be a number or a sum. For ${Number(written)}, type ${number}${e}${digit}. To multiply by ${e}, type ${number}*${e}+${digit}.`,
    );
  },
);

export default numberExponentRule;
