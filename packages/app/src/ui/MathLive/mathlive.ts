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
// decimal, which keeps "0.5(12)" plain. The stored-math grammar refuses that,
// so the ")" could not be typed.
MathfieldElement.repeatingDecimalParentheses = false;

// With no markup named, MathLive leaves its tags for speech synthesizers in
// what it announces as the caret moves. `"ssml"` would wrap that in a document.
// Once https://github.com/arnog/mathlive/issues/3148 is fixed, this and
// `withoutMarkup` in `spoken.ts` can go.
MathfieldElement.textToSpeechMarkup = "ssml_step";
