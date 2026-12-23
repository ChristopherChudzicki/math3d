/**
 * Putting this in a separate file because eslint gets confused about multiple
 * js imports from same bundle
 */
import "mathlive/fonts.css";
import "mathlive/static.css";
import { MathfieldElement } from "mathlive";

// Null turns off MathLive's rewrite of a typed "1e3" as "1\times10^{3}",
// which is outside the stored-math grammar.
MathfieldElement.scientificNotationTemplate = null;

// A parenthesis after a decimal is a product here, never MathLive's repeating
// decimal: "0.5(3)" gets the same \left(…\right) as "0.5(x)".
MathfieldElement.repeatingDecimalParentheses = false;
