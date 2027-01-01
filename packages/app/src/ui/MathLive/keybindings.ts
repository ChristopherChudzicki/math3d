import type { Keybinding } from "@math3d/math-live";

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
 * Whether `command` switches between math and text (shift+alt+T, shift+").
 * It turns a selected `xy` into `\text{x y}`, and MathLive (0.111) fires no
 * `input` for that, so the app would keep `xy`.
 */
const switchesMathAndText = ([name, mode]: readonly unknown[]) =>
  name === "switchMode" && (mode === "text" || mode === "math");

/** `bindings` without those that write text outside the stored-math grammar. */
const grammarKeybindings = (bindings: readonly Keybinding[]): Keybinding[] =>
  bindings.flatMap((binding) => {
    const { command } = binding;
    if (typeof command === "string") {
      return REFUSED_COMMANDS.has(command) ? [] : [binding];
    }
    if (switchesMathAndText(command)) return [];
    const [name, text]: readonly unknown[] = command;
    if (name !== "insert") return [binding];
    // The "^" key of a German layout. Inserted, "^" stays bare in an empty
    // field, and after `x^2` it writes `x^2^{}`.
    if (text === "^") return [{ ...binding, command: "moveToSuperscript" }];
    return typeof text === "string" && REFUSED_INSERTS.has(text)
      ? []
      : [binding];
  });

export { grammarKeybindings };
