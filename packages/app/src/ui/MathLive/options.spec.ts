import { test, expect } from "vitest";
import { mathWithTransform } from "@math3d/custom-mathjs";
import { FUNCTION_ARITY, isNameCommand, latexParser } from "@math3d/parser";
import { inlineShortcuts } from "./options";

// `\theta_{H}` is a name, not a command, so it isn't checked: it needs
// parentheses, since `\theta_{H}x` is the name `theta_Hx`.
test("the parser applies every built-in function command a shortcut produces", () => {
  const functionNames = Object.values(inlineShortcuts)
    .map((latex) => latex.match(/^\\(?:operatorname\{)?(\w+)\}?$/)?.[1])
    .filter(
      (name): name is string =>
        !!name &&
        // Operators, which the parser reads as words, not calls.
        !["and", "or", "not"].includes(name) &&
        typeof (mathWithTransform as Record<string, unknown>)[name] ===
          "function",
    );
  expect(functionNames).toContain("sin");
  expect(functionNames.filter((name) => !(name in FUNCTION_ARITY))).toEqual([]);
});

test("the parser reads every other bare command a shortcut produces as a name", () => {
  const commands = Object.values(inlineShortcuts)
    .map((latex) => latex.match(/^\\(\w+)$/)?.[1])
    .filter(
      (name): name is string =>
        !!name &&
        !(name in FUNCTION_ARITY) &&
        // Relations and the product sign, which are not names.
        !["le", "ge", "ne", "cdot"].includes(name),
    );
  expect(commands).toContain("varphi");
  expect(commands.filter((name) => !isNameCommand(name))).toEqual([]);
});

test("each accent shortcut is the letter, then the accent, and parses as that name", () => {
  const accented = Object.entries(inlineShortcuts).flatMap(([typed, latex]) => {
    const match = latex.match(/^\\(hat|vec|bar|tilde)\{\\?(\w+)\}$/);
    return match ? [{ typed, latex, accent: match[1], letter: match[2] }] : [];
  });
  expect(accented).toContainEqual(
    expect.objectContaining({ typed: "thetahat", latex: "\\hat{\\theta}" }),
  );
  expect(accented).toContainEqual(
    expect.objectContaining({ typed: "Atilde", latex: "\\tilde{A}" }),
  );
  accented.forEach(({ typed, latex, accent, letter }) => {
    expect(typed).toBe(`${letter}${accent}`);
    expect(latexParser.parse(latex).dependencies).toEqual(
      new Set([`${letter}$${accent}`]),
    );
  });
});
