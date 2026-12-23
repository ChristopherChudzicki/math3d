import type { VirtualKeyboardLayout } from "mathlive";
// Loading mathlive defines window.mathVirtualKeyboard.
import "./mathlive";
import { CASES_TEMPLATE } from "./options";

const { mathVirtualKeyboard } = window;

type CustomKeyboards = "numeric" | "functions";

/**
 * A bracket's keycap types the key, which MathLive pairs into a fence as it
 * does the physical key. Inserted, "\left(", "1" and "\right)" pair with
 * nothing and leave `1\right)`, which the stored-math grammar refuses.
 */
const bracket = (key: string) => ({ label: key, key });

const LAYOUTS: Record<CustomKeyboards, VirtualKeyboardLayout> = {
  numeric: {
    label: "123",
    labelClass: "MLK__tex-math",
    tooltip: "keyboard.tooltip.numeric",
    rows: [
      [
        {
          latex: "x",
          shift: "y",
          variants: [
            "y",
            "z",
            "t",
            "r",
            "x^2",
            "x^n",
            "x^{#?}",
            "x_n",
            "x_i",
            "x_{#?}",
            { latex: "f\\left(#?\\right)", class: "small" },
            { latex: "g\\left(#?\\right)", class: "small" },
          ],
        },
        { latex: "n", shift: "a", variants: ["i", "j", "p", "k", "a", "u"] },
        "[separator-5]",
        "[7]",
        "[8]",
        "[9]",
        "[/]",
        "[separator-5]",
        {
          latex: "e^{#0}",
          shift: "\\ln",
          class: "hide-shift",
          variants: ["\\exp", "\\ln", "\\log"],
        },
        {
          latex: "I",
          aside: "imaginary unit",
        },
        {
          latex: "\\pi",
          shift: {
            latex: "\\tau",
          },
        },
      ],
      [
        bracket("["),
        bracket("]"),
        "[separator-5]",
        "[4]",
        "[5]",
        "[6]",
        {
          latex: "\\cdot",
          insert: "\\cdot",
        },
        "[separator-5]",
        {
          latex: "#@^2",
        },
        {
          latex: "#@^{#0}",
          class: "hide-shift",
          shift: "#@_{#?}",
        },
        {
          latex: "\\sqrt{#0}",
        },
      ],
      [
        bracket("("),
        bracket(")"),
        "[separator-5]",
        "[1]",
        "[2]",
        "[3]",
        { latex: "-" },
        "[separator-5]",
        {
          latex: "\\hat{i}",
          aside: "[1,0,0]",
          shift: { latex: "\\hat{x}" },
        },
        {
          latex: "\\hat{j}",
          aside: "[0,1,0]",
          shift: { latex: "\\hat{y}" },
        },
        {
          latex: "\\hat{k}",
          aside: "[0,0,1]",
          shift: { latex: "\\hat{z}" },
        },
      ],
      [
        { label: "[shift]", width: 2.0 },
        "[separator-5]",
        { latex: "0" },
        "[separator-20]",
        { latex: "+" },
        "[separator-5]",
        "[left]",
        "[right]",
        { label: "[backspace]", width: 1.0 },
      ],
    ],
  },
  functions: {
    label: "f(x)",
    labelClass: "MLK__tex-math",
    tooltip: "keyboard.tooltip.numeric",
    rows: [
      [
        { latex: "<" },
        { latex: ">" },
        "[separator-5]",
        { latex: "\\le" },
        { latex: "\\ge" },
        { latex: "\\ne" },
        "[separator-5]",
        { label: "and", insert: "\\operatorname{and}", class: "small" },
        { label: "or", insert: "\\operatorname{or}", class: "small" },
        { label: "not", insert: "\\operatorname{not}", class: "small" },
        "[separator-5]",
        { label: "cases", insert: CASES_TEMPLATE, class: "small" },
      ],
      [
        { latex: "e^{#0}" },
        { latex: "\\ln" },
        "[separator-5]",
        { latex: "\\sin" }, // middle
        { latex: "\\cos" },
        { latex: "\\tan" },
        "[separator-5]",
        // right
        { latex: "\\frac{\\differentialD#0}{\\differentialD#1}", width: 1.5 },
        { latex: "\\frac{\\partial#0}{\\partial#1}", width: 1.5 },
      ],
      [
        { latex: "\\sqrt{#0}" },
        { latex: "\\operatorname{sign}" },
        "[separator-5]",
        { latex: "\\arcsin", class: "small" }, // middle
        { latex: "\\arccos", class: "small" },
        { latex: "\\arctan", class: "small" },
        "[separator-5]",
        {
          latex: "\\operatorname{unitT}(r,t)",
          insert: "\\operatorname{unitT}\\left(#0,#1\\right)",
          width: 1.0,
          class: "small",
        },
        {
          latex: "\\operatorname{unitN}(r,t)",
          insert: "\\operatorname{unitN}\\left(#0,#1\\right)",
          width: 1.0,
          class: "small",
        },
        {
          latex: "\\operatorname{unitB}(r,t)",
          insert: "\\operatorname{unitB}\\left(#0,#1\\right)",
          width: 1.0,
          class: "small",
        },
      ],
      [
        { latex: "\\operatorname{floor}", class: "small" },
        { latex: "\\operatorname{ceil}", class: "small" },
        "[separator-5]",
        { latex: "\\sinh" }, // middle
        { latex: "\\cosh" },
        { latex: "\\tanh" },
        "[separator-5]",
        { latex: "\\operatorname{Im}\\left(#0\\right)" },
        { latex: "\\operatorname{Re}\\left(#0\\right)" },
        { latex: "\\operatorname{abs}" },
      ],
      [
        { label: "[shift]", width: 2.0 },
        "[separator-5]",
        {
          latex: "\\operatorname{arcsinh}",
          class: "small",
        }, // middle
        {
          latex: "\\operatorname{arccosh}",
          class: "small",
        },
        {
          latex: "\\operatorname{arctanh}",
          class: "small",
        },
        "[separator-5]",
        "[left]",
        "[right]",
        { label: "[backspace]", width: 1.0 },
      ],
    ],
  },
};

export { LAYOUTS, mathVirtualKeyboard };
export type { CustomKeyboards };
