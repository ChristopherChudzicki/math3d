import { isComplex } from "./utils";

const isNotNull = <T>(x: T | null): x is T => {
  return x !== null;
};

// NaN is what an undefined value evaluates to: 0/0, or a cases that matches no
// piece.
const numberToLaTeX = (value: number): string =>
  Number.isNaN(value) ? String.raw`\text{undefined}` : `${value}`;

const scalarToLaTeX = (value: unknown): string | null => {
  if (typeof value === "number") return numberToLaTeX(value);
  if (typeof value === "function") return null;
  if (typeof value === "boolean") return `${value}`;
  if (value === null || value === undefined) return null;
  if (isComplex(value)) {
    const sign = value.im < 0 ? "-" : "+";
    return `${numberToLaTeX(value.re)} ${sign} ${numberToLaTeX(Math.abs(value.im))}i`;
  }
  return null;
};

const maybeVector = (value: unknown): value is unknown[] => {
  return Array.isArray(value) && !Array.isArray(value[0]);
};

const maybeMatrix = (value: unknown): value is unknown[][] => {
  return Array.isArray(value) && maybeVector(value[0]);
};

const toLaTeX = (value: unknown): string | null => {
  if (maybeVector(value)) {
    const vals = value.map((x) => scalarToLaTeX(x));
    if (vals.every(isNotNull)) {
      return `[${vals.join(", ")}]`;
    }
  }
  if (maybeMatrix(value)) {
    const vals = value.map((row) => {
      return row.map((x) => scalarToLaTeX(x));
    });
    if (vals.every((row) => row.every(isNotNull))) {
      return `\\begin{bmatrix}
${vals.map((row) => row.join(" & ")).join(" \\\\\n")}
\\end{bmatrix}`;
    }
    if (vals.every(isNotNull)) {
      return `[${vals.join(", ")}]`;
    }
  }
  return scalarToLaTeX(value);
};

export default toLaTeX;
