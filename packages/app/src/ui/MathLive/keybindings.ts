import type { Keybinding } from "mathlive";

/** What MathLive's default bindings insert that the stored-math grammar refuses. */
const REFUSED_INSERTS = new Set([
  "\\backslash",
  "$\\infty",
  "\\emptyset",
  "\\varnothing",
  "\\sqrt[#0]{#1}",
  "\\~",
  "|",
]);

/**
 * A row command outside a `cases` wraps the field in `\displaylines`, and a
 * column command inside one adds a third column or takes the conditions.
 * `cases.ts` runs the row commands itself, on its own keys.
 */
const REFUSED_COMMANDS = new Set([
  "addRowAfter",
  "addRowBefore",
  "addColumnAfter",
  "addColumnBefore",
  "removeColumn",
]);

/**
 * `bindings` without those that write text outside the stored-math grammar.
 * The E2E test in mathfield-grammar.test.ts runs every binding it leaves.
 */
const grammarKeybindings = (bindings: readonly Keybinding[]): Keybinding[] =>
  bindings.flatMap((binding) => {
    const { command } = binding;
    if (typeof command === "string") {
      return REFUSED_COMMANDS.has(command) ? [] : [binding];
    }
    const [name, text] = command;
    if (name !== "insert") return [binding];
    // The "^" key of a German layout. Inserted, "^" stays bare in an empty
    // field and adds a second superscript to an atom that has one.
    if (text === "^") return [{ ...binding, command: "moveToSuperscript" }];
    return REFUSED_INSERTS.has(text) ? [] : [binding];
  });

export { grammarKeybindings };
