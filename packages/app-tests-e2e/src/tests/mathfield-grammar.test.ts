import type { Locator, Page } from "@playwright/test";
import type { MathfieldElement, Selector } from "mathlive";
import { expect } from "@playwright/test";
import { checkGrammar } from "@math3d/math-grammar";
import { test } from "@/fixtures/users";
import type { Fixtures } from "@/fixtures/users";
import { focusCoords, focusEmptyCoords } from "@/utils/mathfield";
import { getLatex } from "@/utils/selectors";

/*
 * ADR-0014's rule for the editor: no key sequence typed into the app's math
 * field ends with a value outside the stored-math grammar. Keys are pressed
 * for real: MathLive handles its own simulated typing differently.
 */

/** The key that, with shift, types each character on a US keyboard. */
const SHIFTED: Record<string, string> = {
  "!": "Digit1",
  "@": "Digit2",
  "#": "Digit3",
  $: "Digit4",
  "%": "Digit5",
  "^": "Digit6",
  "&": "Digit7",
  "*": "Digit8",
  "(": "Digit9",
  ")": "Digit0",
  _: "Minus",
  "+": "Equal",
  "{": "BracketLeft",
  "}": "BracketRight",
  "|": "Backslash",
  ":": "Semicolon",
  '"': "Quote",
  "<": "Comma",
  ">": "Period",
  "?": "Slash",
  "~": "Backquote",
};

/**
 * What to press for `key`: a character's chord on a US keyboard, or `key`
 * itself when it names a key. Playwright presses "?" with no shift held, and
 * MathLive then runs the binding of the unshifted key, a fraction.
 */
const chord = (key: string) => {
  if (key.length > 1) return key;
  if (key in SHIFTED) return `Shift+${SHIFTED[key]}`;
  if (/[A-Z]/.test(key)) return `Shift+Key${key}`;
  return key === " " ? "Space" : key;
};

const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
);
const PUNCTUATION = PRINTABLE_ASCII.filter((char) =>
  /[^a-zA-Z0-9 ]/.test(char),
);

/** Runs `step` on each item, one after another. */
const inTurn = <T>(items: readonly T[], step: (item: T) => Promise<void>) =>
  items.reduce((done, item) => done.then(() => step(item)), Promise.resolve());

const pressAll = (page: Page, keys: readonly string[]) =>
  inTurn(keys, (key) => page.keyboard.press(chord(key)));

/** `checkGrammar`, and in each `\text{}` only letters, digits and single spaces. */
const isInGrammar = (latex: string) =>
  checkGrammar(latex).ok &&
  Array.from(latex.matchAll(/\\text\{([^}]*)\}/g)).every(([, text]) =>
    /^(?: ?[a-zA-Z0-9])* ?$/.test(text),
  );

/**
 * Empties the focused field and returns it to math mode. The keys end
 * MathLive's run of typed shortcut letters; setting the value and mode covers
 * a key that leaves the field where the keys don't empty it.
 */
const reset = async (page: Page, mf: Locator) => {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await mf.evaluate((el: MathfieldElement) => {
    Object.assign(el, { value: "", mode: "math" });
  });
};

const SWEEPS = [
  { where: "alone in an empty field", before: [], mode: "math" },
  { where: "after x", before: ["x"], mode: "math" },
  // shift+alt+T is MathLive's binding into text mode.
  {
    where: String.raw`inside a \text{}`,
    before: ["Shift+Alt+KeyT", "a", "b", "ArrowLeft"],
    mode: "text",
  },
];

SWEEPS.forEach(({ where, before, mode }) => {
  test(`Each printable ASCII key, typed ${where}, leaves the field inside the grammar`, async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const outside: string[] = [];
    await inTurn(PRINTABLE_ASCII, async (char) => {
      await reset(page, mf);
      await pressAll(page, before);
      expect(await mf.evaluate((el: MathfieldElement) => el.mode)).toBe(mode);
      await page.keyboard.press(chord(char));
      const latex = await mf.evaluate(getLatex);
      if (!isInGrammar(latex)) outside.push(`${char} gives ${latex}`);
    });
    expect(outside).toEqual([]);
  });
});

test.describe("A key whose text the grammar refuses is swallowed", () => {
  const cases: [name: string, keys: string[], expected: string][] = [
    // In text mode the "y" would be text; a prime would be a superscript.
    ["in math mode: a quote, a prime, # and ~", [..."x\"'#~y"], "xy"],
    // In math mode the "z" would follow the text.
    [
      "in text: every punctuation key, and the caret stays in the text",
      [..."otherwise", ...PUNCTUATION, "z"],
      String.raw`\text{otherwisez}`,
    ],
    [
      "in text: a space on either side of a space",
      [..."otherwise  x", "ArrowLeft", " ", "ArrowLeft", " "],
      String.raw`\text{otherwise x}`,
    ],
    // MathLive alone writes this space into the text, twice.
    [
      "in math mode: a space just before text",
      [..."otherwise", "Home", " "],
      String.raw`\text{otherwise}`,
    ],
    [
      "in math mode: a space one atom after text",
      ["y", "Home", ..."otherwise", "ArrowRight", " "],
      String.raw`\text{otherwise}y`,
    ],
    // MathLive alone writes "\,\middle{\vert}\,", set-builder notation.
    [
      "a bar directly inside braces, and the caret stays there",
      [..."{x|y"],
      String.raw`\left\lbrace xy\right\rbrace`,
    ],
    [
      "a bar directly inside braces, before a fraction",
      [..."{1/2", "Home", "ArrowRight", "|", "y"],
      String.raw`\left\lbrace y\frac12\right\rbrace`,
    ],
  ];
  cases.forEach(([name, keys, expected]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await pressAll(page, keys);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
    });
  });
});

test("A typed 1e3 stays as typed", async ({ page, prepareScene }) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await pressAll(page, [..."1e3"]);
  // MathLive's rewrite to "1\times10^{3}" comes a second after the last digit.
  await page.waitForTimeout(1200);
  expect(await mf.evaluate(getLatex)).toBe("1e3");
  // Or at the next key that isn't a digit.
  await page.keyboard.press(chord("+"));
  await expect.poll(() => mf.evaluate(getLatex)).toBe("1e3+");
});

/**
 * The field's value once MathLive has reported the last key. It fires `input`
 * from a timer, and the app rewrites some values there.
 */
const reportedLatex = (mf: Locator) =>
  mf.evaluate(
    (el: MathfieldElement) =>
      new Promise<string>((resolve) => {
        setTimeout(() => resolve(el.getValue()));
      }),
  );

/** The field's value after each key of `keys`. */
const valuesWhileTyping = async (page: Page, mf: Locator, keys: string[]) => {
  const values: string[] = [];
  await inTurn(keys, async (key) => {
    await page.keyboard.press(chord(key));
    values.push(await reportedLatex(mf));
  });
  return values;
};

test.describe("After each key of a sequence the field is inside the grammar", () => {
  const sequences: [name: string, keys: string[], expected: string][] = [
    [
      "a function, a fence, a product, a power and a fraction",
      [..."sin(pi*x)^2/3"],
      String.raw`\sin\frac{\left(\pi\cdot x\right)^2}{3}`,
    ],
    [
      "an array with a subscript",
      [..."[1,2,x_1]+1"],
      String.raw`\left\lbrack1,2,x_1\right\rbrack+1`,
    ],
    // Stock MathLive leaves a "(" typed after a decimal number plain, here
    // straight after a function, where the grammar refuses one.
    [
      "a function's parenthesis after a decimal number",
      [..."2.5cos(2x)+1"],
      String.raw`2.5\cos\left(2x\right)+1`,
    ],
    [
      "a parenthesis after a decimal number, closed from inside a superscript",
      [..."0.5(x^a)+1"],
      String.raw`0.5\left(x^{a}\right)+1`,
    ],
    [
      "a root over bars",
      [..."sqrtx", "ArrowRight", ..."/|y|"],
      String.raw`\frac{\sqrt{x}}{\left|y\right|}`,
    ],
    [
      "a cases, filled and extended",
      [..."casesx^2", "Tab", ..."x<=0", "Tab", ..."e^-x", "Enter", ..."1/2"],
      String.raw`\begin{cases}x^2 & x\le0\\ \frac12 & \placeholder{}\\ e^{-x} & \text{otherwise}\end{cases}`,
    ],
    [
      "a function's parenthesis typed directly inside bars",
      [..."|sin(x)|+1"],
      String.raw`\left|\sin\left(x\right)\right|+1`,
    ],
    [
      "relations and a logical operator",
      [..."f(x,y)=x<=yandy!=0"],
      String.raw`f\left(x,y\right)=x\le y\operatorname{\mathrm{and}}y\ne0`,
    ],
    [
      "a derivative template, an accent and a named function",
      [..."pdifff", "Tab", "x", "ArrowRight", ..."*thetahat*abs(x)"],
      String.raw`\frac{\partial f}{\partial x}\cdot\hat{\theta}\cdot\operatorname{\mathrm{abs}}\left(x\right)`,
    ],
    [
      "text typed on after a shortcut",
      [..."otherwise if x"],
      String.raw`\text{otherwise if x}`,
    ],
    // Each deletion alone would leave the two spaces side by side.
    [
      "a letter between two spaces in text removed by Backspace, and one by Delete",
      [
        ..."otherwise a b c",
        "ArrowLeft",
        "ArrowLeft",
        "Backspace",
        "ArrowLeft",
        "Delete",
      ],
      String.raw`\text{otherwise c}`,
    ],
    [
      "a bar in parentheses inside braces",
      [..."{(x|"],
      String.raw`\left\lbrace\left(x\left|\right|\right)\right\rbrace`,
    ],
    [
      "a bar around a selection inside braces",
      [..."{xy", "Shift+ArrowLeft", "|"],
      String.raw`\left\lbrace x\left|y\right|\right\rbrace`,
    ],
    [
      "a bar inside braces whose closing side is deleted",
      ["{", "x", "ArrowRight", "Backspace", "|"],
      String.raw`\left\lbrace x\left|\right|\right.`,
    ],
  ];
  sequences.forEach(([name, keys, expected]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      const values = await valuesWhileTyping(page, mf, keys);
      expect(values.filter((latex) => !isInGrammar(latex))).toEqual([]);
      expect(values.at(-1)).toBe(expected);
    });
  });
});

/** A point `fraction` of the way across the first function name in `mf`. */
const pointOnName = (mf: Locator, fraction: number) =>
  mf.evaluate((el: MathfieldElement, across) => {
    const offsets = Array.from({ length: el.lastOffset + 1 }, (_, i) => i);
    const bounds = offsets
      .map((o) => el.getElementInfo(o))
      .find((info) => info?.latex?.startsWith("\\operatorname{"))?.bounds;
    if (!bounds) throw new Error("No function name");
    const { x, y, width, height } = bounds;
    return [x + width * across, y + height / 2] as const;
  }, fraction);

// MathLive alone lets the caret into the letters of a name it has no command
// for, where an edit writes the name in pieces.
test.describe("A function's name is one unit", () => {
  const LOADED = String.raw`2+\operatorname{norm}\left(x\right)`;
  // "floor" is typed through the app's shortcut.
  const TYPED = [..."2+floor(x"];
  const typed = String.raw`\operatorname{\mathrm{floor}}`;

  const cases: {
    name: string;
    loaded?: string;
    keys: string[];
    expected: string;
  }[] = [
    {
      name: "Right crosses a loaded name in one press",
      loaded: LOADED,
      keys: ["Home", "ArrowRight", "ArrowRight", "ArrowRight", "y"],
      expected: String.raw`2+\operatorname{norm}y\left(x\right)`,
    },
    // A loaded value leaves the caret at its end without a selection-change.
    {
      name: "Left crosses a name that ends a loaded field",
      loaded: String.raw`2+\operatorname{norm}`,
      keys: ["End", "ArrowLeft", "y"],
      expected: String.raw`2+y\operatorname{norm}`,
    },
    {
      name: "Right from before a name with a script enters the script",
      keys: [..."floor^2", "Home", "ArrowRight", "y"],
      expected: String.raw`${typed}^{y2}`,
    },
    {
      name: "Left from the start of a name's script crosses the name",
      keys: [..."floor^2", "ArrowLeft", "ArrowLeft", "y"],
      expected: String.raw`y${typed}^2`,
    },
    {
      name: "Backspace after a name removes it whole",
      keys: [...TYPED, "Home", ...Array(3).fill("ArrowRight"), "Backspace"],
      expected: String.raw`2+\left(x\right)`,
    },
    {
      name: "Delete before a name removes it whole",
      keys: [...TYPED, ...Array(3).fill("ArrowLeft"), "Delete"],
      expected: String.raw`2+\left(x\right)`,
    },
    // MathLive alone steps into the name and deletes nothing.
    {
      name: "Alt+Backspace after a name removes it whole",
      keys: [..."2+floor", "Alt+Backspace"],
      expected: "2+",
    },
    {
      name: "Alt+Delete before a name removes it whole",
      keys: [...TYPED, ...Array(3).fill("ArrowLeft"), "Alt+Delete"],
      expected: String.raw`2+\left(x\right)`,
    },
    {
      name: "Shift+Right from before a name takes it in whole",
      keys: [
        ...TYPED,
        "Home",
        "ArrowRight",
        "ArrowRight",
        "Shift+ArrowRight",
        "y",
      ],
      expected: String.raw`2+y\left(x\right)`,
    },
    {
      name: "Shift+Left from after a name takes it in whole",
      keys: [...TYPED, "ArrowLeft", "ArrowLeft", "Shift+ArrowLeft", "y"],
      expected: String.raw`2+y\left(x\right)`,
    },
    {
      name: "Shift+Left gives back the name Shift+Right took in",
      keys: [
        ...TYPED,
        "Home",
        "ArrowRight",
        "ArrowRight",
        "Shift+ArrowRight",
        "Shift+ArrowLeft",
        "y",
      ],
      expected: String.raw`2+y${typed}\left(x\right)`,
    },
    {
      name: "Shift+Left out of a name's script takes in the name and its script",
      keys: [..."floor^2", "Shift+ArrowLeft", "Shift+ArrowLeft", "y"],
      expected: "y",
    },
    {
      name: "Shift+Right over a name in another name's script takes in the inner name only",
      loaded: String.raw`\operatorname{norm}^{2\operatorname{sign}\left(x\right)}`,
      keys: ["Home", "ArrowRight", "ArrowRight", "Shift+ArrowRight", "y"],
      expected: String.raw`\operatorname{\mathrm{norm}}^{2y\left(x\right)}`,
    },
  ];
  cases.forEach(({ name, loaded, keys, expected }) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusCoords(page, prepareScene, loaded ?? "");
      const values = await valuesWhileTyping(page, mf, keys);
      expect(values.filter((latex) => !isInGrammar(latex))).toEqual([]);
      expect(values.at(-1)).toBe(expected);
    });
  });

  // The field's error is read from the scene's copy of its value.
  test("A name removed by Alt+Backspace is removed from the scene's value too", async ({
    page,
    prepareScene,
  }) => {
    const coords = String.raw`\left\lbrack1,2,3\right\rbrack`;
    const mf = await focusCoords(page, prepareScene, coords);
    await pressAll(page, ["End", ..."floor"]);
    await expect(mf).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Alt+Backspace");
    await expect(mf).toHaveAttribute("aria-invalid", "false");
    expect(await mf.evaluate(getLatex)).toBe(coords);
  });

  test("A letter, a digit, +, ( and ^ typed at each caret stop around a name leave the name as it was", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    // Before 2, +, the name, (, x and ), and after ).
    const stops = Array.from({ length: 7 }, (_, i) => i);
    const runs = stops.flatMap((stop) =>
      [..."y2+(^"].map((key) => ({ stop, key })),
    );
    const changed: string[] = [];
    await inTurn(runs, async ({ stop, key }) => {
      await reset(page, mf);
      await pressAll(page, [...TYPED, "Home"]);
      await pressAll(page, Array(stop).fill("ArrowRight"));
      await page.keyboard.press(chord(key));
      const latex = await reportedLatex(mf);
      if (!isInGrammar(latex) || !latex.includes(typed)) {
        changed.push(`${key} at stop ${stop} gives ${latex}`);
      }
    });
    expect(changed).toEqual([]);
  });

  test("A click on a name puts the caret on the nearer side of it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusCoords(page, prepareScene, LOADED);
    await page.mouse.click(...(await pointOnName(mf, 0.25)));
    await page.keyboard.press("y");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`2+y\operatorname{norm}\left(x\right)`);
    await page.mouse.click(...(await pointOnName(mf, 0.75)));
    await page.keyboard.press("z");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`2+y\operatorname{norm}z\left(x\right)`);
  });

  // A press on the field puts the caret on the nearer side; a press on a
  // keyboard key comes after it and must not.
  test("The virtual keyboard's arrow crosses a name after a click on the field", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusCoords(page, prepareScene, LOADED);
    await page.getByRole("button", { name: "Enable math keyboard" }).click();
    await page.mouse.click(...(await pointOnName(mf, 0.75)));
    await page
      .locator(".ML__keyboard .MLK__layer.is-visible")
      .locator('[data-command*="moveToPreviousChar"]')
      .click();
    await page.keyboard.press("y");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`2+y\operatorname{norm}\left(x\right)`);
  });

  // The small math field moves the caret to the pointer on a right-click.
  test("A right-click on a name puts the caret beside it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusCoords(page, prepareScene, LOADED);
    await page.mouse.click(...(await pointOnName(mf, 0.25)), {
      button: "right",
    });
    await page.keyboard.press("y");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`2+y\operatorname{norm}\left(x\right)`);
  });
});

// A virtual key sends the field no keydown: MathLive types the key itself.
test.describe("The virtual keyboard's bracket keys type what the physical keys do", () => {
  const virtual = (label: string) => ({ label });
  const cases: [
    name: string,
    steps: (string | { label: string })[],
    expected: string,
  ][] = [
    [
      "( and ) make a fence that the next key follows",
      [virtual("("), "1", virtual(")"), "+", "1"],
      String.raw`\left(1\right)+1`,
    ],
    [
      "[ and ] make a fence that the next key follows",
      [virtual("["), "1", virtual("]"), "+", "1"],
      String.raw`\left\lbrack1\right\rbrack+1`,
    ],
    [") with no fence open is a plain )", ["1", virtual(")")], "1)"],
    [
      "( goes around a selection",
      ["x", "y", "Shift+ArrowLeft", virtual("(")],
      String.raw`x\left(y\right)`,
    ],
    [
      "in text each is swallowed, and the caret stays in the text",
      [..."otherwise", ...[..."()[]"].map(virtual), "z"],
      String.raw`\text{otherwisez}`,
    ],
  ];
  cases.forEach(([name, steps, expected]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await page.getByRole("button", { name: "Enable math keyboard" }).click();
      const layer = page.locator(".ML__keyboard .MLK__layer.is-visible");
      const values: string[] = [];
      await inTurn(steps, async (step) => {
        if (typeof step === "string") await page.keyboard.press(chord(step));
        else await layer.getByLabel(step.label, { exact: true }).click();
        values.push(await reportedLatex(mf));
      });
      expect(values.filter((latex) => !isInGrammar(latex))).toEqual([]);
      expect(values.at(-1)).toBe(expected);
    });
  });
});

test.describe("Text pasted into a math field", () => {
  /** Pastes `text` with the keyboard, as a person does. */
  const paste = async (page: Page, text: string) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.keyboard.press("ControlOrMeta+v");
  };

  test.beforeEach(async ({ page }) => {
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("is rewritten into the grammar's spelling", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const cases: [pasted: string, expected: string, before?: string[]][] = [
      ["g(t) = 2*t", String.raw`g\left(t\right)=2\cdot t`],
      [
        String.raw`\sin(2(u + 1))`,
        String.raw`\sin\left(2\left(u+1\right)\right)`,
      ],
      ["e^(k.*t)", String.raw`e^{\left(k\cdot t\right)}`],
      // MathLive's own paste removes the marks around math.
      ["$$ h(v) $$", String.raw`h\left(v\right)`],
      [String.raw`\begin{equation*}2*t\end{equation*}`, String.raw`2\cdot t`],
      ["`a*b`", String.raw`a\cdot b`],
      // Into text, where typing takes letters, digits and single spaces.
      [
        " if (t > 0)\n",
        String.raw`\text{otherwise if t 0 }`,
        [..."otherwise "],
      ],
    ];
    await inTurn(cases, async ([pasted, expected, before = []]) => {
      await reset(page, mf);
      await pressAll(page, before);
      await paste(page, pasted);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
      expect(isInGrammar(expected)).toBe(true);
    });
  });

  test("replaces a selection, leaves the caret after it, and is one undo step", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [..."x+y", "ArrowLeft", "Shift+ArrowLeft"]);
    await paste(page, "*(t)");
    const pasted = String.raw`x\cdot\left(t\right)y`;
    await expect.poll(() => mf.evaluate(getLatex)).toBe(pasted);
    await page.keyboard.press("2");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`x\cdot\left(t\right)2y`);
    // ctrl+z is MathLive's undo where the browser reports Windows, as
    // Playwright's Desktop Chrome does on every host.
    await page.keyboard.press("Control+z");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(pasted);
    await page.keyboard.press("Control+z");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("x+y");
  });

  // Setting the field's whole value would close the open parenthesis around
  // everything after it.
  test("leaves a parenthesis typed before it open, for a ) typed after it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [..."a+b", "Home", "("]);
    await paste(page, "g(t)");
    await page.keyboard.press(chord(")"));
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\left(g\left(t\right)\right)a+b`);
  });

  test("stays in the field when the rewrites can't bring it inside the grammar", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await paste(page, "[1, 2, (3)]");
    const rewritten = String.raw`[1,2,\left(3\right)]`;
    await expect.poll(() => mf.evaluate(getLatex)).toBe(rewritten);
    expect(isInGrammar(rewritten)).toBe(false);
  });
});

test.describe("One side of a loaded fence, deleted and retyped, gives the fence as loaded", () => {
  const fences: [open: string, close: string, loaded: string][] = [
    ["(", ")", String.raw`\left(x+1\right)`],
    ["[", "]", String.raw`\left\lbrack x+1\right\rbrack`],
    ["{", "}", String.raw`\left\lbrace x+1\right\rbrace`],
    ["|", "|", String.raw`\left|x+1\right|`],
  ];
  const cases = fences.flatMap(([open, close, loaded]) => [
    {
      name: `the opening ${open} of ${loaded}`,
      loaded,
      keys: ["Home", "ArrowRight", "Backspace", open],
    },
    {
      name: `the closing ${close} of ${loaded}`,
      loaded,
      keys: ["End", "Backspace", close],
    },
  ]);
  const check =
    (loaded: string, keys: string[]) =>
    async ({ page, prepareScene }: Pick<Fixtures, "page" | "prepareScene">) => {
      const mf = await focusCoords(page, prepareScene, loaded);
      const values = await valuesWhileTyping(page, mf, keys);
      expect(values.filter((latex) => !isInGrammar(latex))).toEqual([]);
      // The Backspace took the side away.
      expect(values.at(-2)).not.toBe(loaded);
      expect(values.at(-1)).toBe(loaded);
    };
  cases.forEach(({ name, loaded, keys }) => {
    test(name, check(loaded, keys));
  });

  // With the caret there a ")", "]" or "}" closes its fence.
  test.fail(
    "a closing bar retyped from after the fence opens a second fence",
    check(String.raw`\left|x+1\right|`, ["End", "Backspace", "End", "|"]),
  );
});

test("No key binding's command writes text outside the grammar", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  const bindings = await mf.evaluate((el: MathfieldElement) =>
    el.keybindings.map(({ key, command }) => ({ key, command })),
  );
  // Each start, with the atom the caret follows (none: the field's start).
  const starts = [
    { latex: "", after: "" },
    { latex: "x", after: "x" },
    {
      latex: String.raw`\begin{cases}a&b\\c&\text{otherwise}\end{cases}`,
      after: "a",
    },
  ];
  const runs = bindings
    // These reach outside the field: the clipboard, speech, a menu, a keyboard.
    .filter(({ command }) => !/Clipboard|^speak|^toggle/.test(`${command}`))
    .flatMap((binding) => starts.map((start) => ({ ...binding, ...start })));
  const written: string[] = [];
  const outside: string[] = [];
  await inTurn(runs, async ({ key, command, latex, after }) => {
    const value = await mf.evaluate(
      async (el: MathfieldElement, run) => {
        el.setValue(run.latex);
        const offsets = Array.from({ length: el.lastOffset + 1 }, (_, i) => i);
        Object.assign(el, {
          position:
            offsets.find((o) => el.getElementInfo(o)?.latex === run.after) ?? 0,
          // An earlier command may have switched it.
          mode: "math",
        });
        // Moving up or down needs the new value drawn.
        await new Promise(requestAnimationFrame);
        el.executeCommand(run.command as Selector);
        return el.getValue();
      },
      { command, latex, after },
    );
    written.push(value);
    if (!isInGrammar(value)) {
      outside.push(`${key} (${command}) after "${latex}" gives ${value}`);
    }
  });
  // alt+p, so the commands above did run.
  expect(written).toContain(String.raw`x\pi`);
  expect(outside).toEqual([]);
});
