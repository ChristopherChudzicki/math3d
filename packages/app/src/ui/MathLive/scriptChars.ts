/** A run of superscript characters, or of subscript ones. */
const SCRIPT_RUN = /([⁰ⁱ¹²³⁴-⁹⁺⁻⁼ⁿ]+)|[₀-₉₊₋₌ₐₑₒₓ]+/g;

/**
 * `text` with its superscript and subscript characters as scripts: "x¹²" as
 * `x^{12}`. MathLive (0.111) writes a "²" as the four symbols of `^{2}`, and
 * deleting any one of them leaves the grammar, so Backspace after an "x²" would
 * do nothing. It writes "x₂" as `x\_{2}`, outside the grammar.
 */
const writeScripts = (text: string): string =>
  text.replace(SCRIPT_RUN, (run, isSuper?: string) => {
    // NFKC gives each one's plain character, and "−" for a minus.
    const plain = run.normalize("NFKC").replaceAll("−", "-");
    return `${isSuper ? "^" : "_"}{${plain}}`;
  });

export { writeScripts };
