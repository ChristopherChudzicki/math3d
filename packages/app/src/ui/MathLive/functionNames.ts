/*
 * MathLive (0.111) writes a function's name in pieces once a key edits it: a
 * "y" typed into `\operatorname{abs}` gives
 * `\operatorname{\mathrm{ab}\mathrm{y}\mathrm{s}}`, or `\mathrm{abs}y` at the
 * name's end. The pieces display as one name, and the stored-math grammar
 * takes a name as one word. The E2E tests in mathfield-grammar.test.ts type
 * into names.
 */

const PIECE = /\\mathrm\{([a-zA-Z0-9]+)\}/g;
const NAME_IN_PIECES =
  /\\operatorname\{((?:\\mathrm\{[a-zA-Z0-9]+\}|[a-zA-Z0-9])+)\}/g;

/**
 * `latex` with each function name that is split into pieces written as one
 * word. A name that would start with a digit, or that holds anything but
 * letters and digits, is left as it is.
 */
const rejoinFunctionNames = (latex: string): string =>
  latex.replace(NAME_IN_PIECES, (whole, pieces: string) => {
    const name = pieces.replace(PIECE, "$1");
    const isOnePiece = pieces === name || pieces === `\\mathrm{${name}}`;
    return isOnePiece || /^\d/.test(name) ? whole : `\\operatorname{${name}}`;
  });

export { rejoinFunctionNames };
