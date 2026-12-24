import { ACCENTS } from "@math3d/parser";

/** A two-piece `cases`, caret in the first value. */
export const CASES_TEMPLATE = String.raw`\begin{cases}#?&#?\\#?&\text{otherwise}\end{cases}`;

export const GREEK = {
  alpha: "\\alpha",
  beta: "\\beta",
  gamma: "\\gamma",
  delta: "\\delta",
  epsilon: "\\epsilon",
  zeta: "\\zeta",
  eta: "\\eta",
  theta: "\\theta",
  iota: "\\iota",
  kappa: "\\kappa",
  lambda: "\\lambda",
  mu: "\\mu",
  nu: "\\nu",
  xi: "\\xi",
  omicron: "\\omicron",
  pi: "\\pi",
  rho: "\\rho",
  sigma: "\\sigma",
  tau: "\\tau",
  upsilon: "\\upsilon",
  phi: "\\phi",
  chi: "\\chi",
  psi: "\\psi",
  omega: "\\omega",
  // variant greek; each wins over the shorter name it ends in (`phi`)
  varepsilon: "\\varepsilon",
  vartheta: "\\vartheta",
  varkappa: "\\varkappa",
  varpi: "\\varpi",
  varrho: "\\varrho",
  varsigma: "\\varsigma",
  varphi: "\\varphi",
  // greek, Capital
  Gamma: "\\Gamma",
  Delta: "\\Delta",
  Theta: "\\Theta",
  Lambda: "\\Lambda",
  Xi: "\\Xi",
  Pi: "\\Pi",
  Sigma: "\\Sigma",
  Upsilon: "\\Upsilon",
  Phi: "\\Phi",
  Psi: "\\Psi",
  Omega: "\\Omega",
  // variant greek, Capital
  varGamma: "\\varGamma",
  varDelta: "\\varDelta",
  varTheta: "\\varTheta",
  varLambda: "\\varLambda",
  varXi: "\\varXi",
  varPi: "\\varPi",
  varSigma: "\\varSigma",
  varUpsilon: "\\varUpsilon",
  varPhi: "\\varPhi",
  varPsi: "\\varPsi",
  varOmega: "\\varOmega",
};

const shortcuts = {
  // trig
  sin: "\\sin",
  cos: "\\cos",
  tan: "\\tan",
  csc: "\\csc",
  sec: "\\sec",
  cot: "\\cot",
  // inverse trig
  arcsin: "\\arcsin",
  arccos: "\\arccos",
  arctan: "\\arctan",
  arccsc: "\\arccsc",
  arcsec: "\\arcsec",
  // MathLive has no \arccot, \csch or \sech, and draws each as an error.
  arccot: "\\operatorname{arccot}",
  // hyperbolic trig
  sinh: "\\sinh",
  cosh: "\\cosh",
  tanh: "\\tanh",
  csch: "\\operatorname{csch}",
  sech: "\\operatorname{sech}",
  coth: "\\coth",
  // inverse hyperbolic trig
  arcsinh: "\\operatorname{arcsinh}",
  arccosh: "\\operatorname{arccosh}",
  arctanh: "\\operatorname{arctanh}",
  arccsch: "\\operatorname{arccsch}",
  arcsech: "\\operatorname{arcsech}",
  arccoth: "\\operatorname{arccoth}",
  // misc
  abs: "\\operatorname{abs}",
  norm: "\\operatorname{norm}",
  sign: "\\operatorname{sign}",
  floor: "\\operatorname{floor}",
  ceil: "\\operatorname{ceil}",
  root: "\\operatorname{root}",
  max: "\\operatorname{max}",
  min: "\\operatorname{min}",
  sum: "\\operatorname{sum}",
  mean: "\\operatorname{mean}",
  lcm: "\\operatorname{lcm}",
  arg: "\\operatorname{arg}",
  ones: "\\operatorname{ones}",
  identity: "\\operatorname{identity}",
  dotMultiply: "\\operatorname{dotMultiply}",
  rescale: "\\operatorname{rescale}",
  heaviside: "\\theta_{H}",
  // sqrt
  sqrt: "\\sqrt{#?}",
  // exp
  exp: "\\exp",
  ln: "\\ln",
  log: "\\log",
  ...GREEK,
  // derivatives
  pdiff: "\\frac{\\partial#?}{\\partial#?}",
  diff: "\\frac{\\differentialD#?}{\\differentialD#?}",
  unitT: "\\operatorname{unitT}",
  unitN: "\\operatorname{unitN}",
  unitB: "\\operatorname{unitB}",
  grad: "\\operatorname{grad}",
  curl: "\\operatorname{curl}",
  div: "\\operatorname{div}",
  // operators
  "*": "\\cdot",
  // relations and logic. A name containing `and`, `or` or `not` is split, as
  // `cos` splits `cost`, unless a longer shortcut (`norm`, `floor`) wins.
  "<=": "\\le",
  ">=": "\\ge",
  "!=": "\\ne",
  and: "\\operatorname{and}",
  or: "\\operatorname{or}",
  not: "\\operatorname{not}",
  // piecewise
  cases: CASES_TEMPLATE,
  otherwise: "\\text{otherwise}",
};

const LETTERS = {
  ...Object.fromEntries(
    [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => [
      l,
      l,
    ]),
  ),
  ...GREEK,
};

/**
 * A letter or Greek letter, then an accent's name: `ehat` → `\hat{e}`. The
 * letter comes first so that the caret ends after the accent. MathLive tries
 * the longest typed suffix first, so `thetahat` beats `etahat` and `ahat`.
 */
const accentShortcuts = Object.fromEntries(
  Object.entries(LETTERS).flatMap(([name, latex]) =>
    ACCENTS.map((accent) => [`${name}${accent}`, `\\${accent}{${latex}}`]),
  ),
);

export const inlineShortcuts = { ...shortcuts, ...accentShortcuts };
