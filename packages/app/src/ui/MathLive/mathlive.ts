/**
 * Putting this in a separate file because eslint gets confused about multiple
 * js imports from same bundle
 */
import "mathlive/fonts.css";
import "mathlive/static.css";
import { MathfieldElement } from "mathlive";

// A parenthesis after a decimal number is a product here, never a repeating
// decimal: "0.5(12)" gets the same \left(…\right) as "0.5(x)".
MathfieldElement.repeatingDecimalParentheses = false;
