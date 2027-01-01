/**
 * Putting this in a separate file because eslint gets confused about multiple
 * js imports from same bundle
 */
import "@math3d/mathlive/fonts.css";
import { MathfieldElement } from "@math3d/mathlive";

// Null turns off MathLive's rewrite of a typed "1e3" as "1\times10^{3}",
// which is outside the stored-math grammar.
MathfieldElement.scientificNotationTemplate = null;

// A parenthesis after a decimal is a product here, never MathLive's repeating
// decimal, which keeps "0.5(12)" plain. The stored-math grammar refuses that,
// so the ")" could not be typed.
MathfieldElement.repeatingDecimalParentheses = false;

// MathLive mounts its keyboard on the body and reads the theme from an
// ancestor. Unset, the keyboard turns dark in a browser that prefers dark.
document.body.setAttribute("theme", "light");
