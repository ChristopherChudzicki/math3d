import type { Locator, Page } from "@playwright/test";
import type { MathfieldElement } from "@math3d/math-live";
import { expect } from "@playwright/test";
import { checkGrammar } from "@math3d/math-grammar";
import { test } from "@/fixtures/users";
import {
  expectError,
  expectNoError,
  focusCoords,
  focusEmptyCoords,
  focusStoredCoords,
  reportedLatex,
} from "@/utils/mathfield";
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

/** The keys that type `text`, one per character. */
const keysOf = (text: string) => Array.from(text);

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

/**
 * `key`, with Cmd for Ctrl in undo and redo where the page reports a Mac:
 * MathLive binds the two by that platform, and ignores the other's keys.
 */
const onPlatform = async (page: Page, key: string) => {
  if (key !== "Control+z" && key !== "Control+y") return key;
  const isMac = await page.evaluate(() => {
    const { userAgentData } = navigator as { userAgentData?: Navigator };
    return /^mac/i.test(userAgentData?.platform ?? navigator.platform);
  });
  if (!isMac) return key;
  return key === "Control+z" ? "Meta+z" : "Meta+Shift+z";
};

/**
 * The printable ASCII characters but for letters and digits, none of which
 * can take a field out of the grammar alone.
 */
const SPACE_AND_PUNCTUATION = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
).filter((char) => /[^a-zA-Z0-9]/.test(char));

/** Runs `step` on each item, one after another. */
const inTurn = <T>(items: readonly T[], step: (item: T) => Promise<void>) =>
  items.reduce((done, item) => done.then(() => step(item)), Promise.resolve());

/** Presses `key`, a character or the name of a key or chord. */
const press = async (page: Page, key: string) =>
  page.keyboard.press(await onPlatform(page, chord(key)));

const pressAll = (page: Page, keys: readonly string[]) =>
  inTurn(keys, (key) => press(page, key));

/** `checkGrammar`, and in each `\text{}` only letters, digits and single spaces. */
const isInGrammar = (latex: string) =>
  checkGrammar(latex).ok &&
  Array.from(latex.matchAll(/\\text\{([^}]*)\}/g)).every(([, text]) =>
    /^(?: ?[a-zA-Z0-9])* ?$/.test(text),
  );

/**
 * Empties the focused field, or sets it to `latex`, and returns it to math
 * mode. The keys end MathLive's run of typed shortcut letters; setting the
 * value and mode covers a key that leaves the field where the keys don't
 * empty it.
 */
const reset = async (page: Page, mf: Locator, latex = "") => {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await mf.evaluate((el: MathfieldElement, value) => {
    Object.assign(el, { value, mode: "math" });
  }, latex);
};

const SWEEPS = [
  { where: "alone in an empty field", before: [], mode: "math", typed: "+" },
  {
    where: String.raw`inside a \text{}`,
    before: [...keysOf("otherwise"), "ArrowLeft"],
    mode: "text",
    typed: String.raw`\text{otherwis e}`,
  },
];

SWEEPS.forEach(({ where, before, mode, typed }) => {
  test(`Space and each punctuation key, typed ${where}, leave the field inside the grammar`, async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const values: string[] = [];
    const outside: string[] = [];
    await inTurn(SPACE_AND_PUNCTUATION, async (char) => {
      await reset(page, mf);
      await pressAll(page, before);
      expect(await mf.evaluate((el: MathfieldElement) => el.mode)).toBe(mode);
      await page.keyboard.press(chord(char));
      const latex = await reportedLatex(mf);
      values.push(latex);
      if (!isInGrammar(latex)) outside.push(`${char} gives ${latex}`);
    });
    // What one of the keys writes, so the keys did reach the field.
    expect(values).toContain(typed);
    expect(outside).toEqual([]);
  });
});

/**
 * A key to press, a character with a key of its own on another keyboard, the
 * label of a virtual-keyboard key to click, or text to insert as an input
 * method does. The last two send the field no keydown.
 */
type Key = string | { char: string } | { label: string } | { text: string };
const foreign = (char: string) => ({ char });
const virtual = (label: string) => ({ label });
const inserted = (text: string) => ({ text });

/**
 * Presses a key that types `char`, which Playwright's US keyboard lacks. Only
 * Chromium can: elsewhere `char` is inserted with no key pressed.
 */
const pressForeign = async (page: Page, char: string) => {
  if (page.context().browser()?.browserType().name() !== "chromium") {
    await page.keyboard.insertText(char);
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await Promise.all([
    cdp.send("Input.dispatchKeyEvent", {
      key: char,
      type: "keyDown",
      text: char,
    }),
    cdp.send("Input.dispatchKeyEvent", { key: char, type: "keyUp" }),
  ]);
};

/** The field's value after each key of `keys`. */
const valuesWhileTyping = async (page: Page, mf: Locator, keys: Key[]) => {
  const layer = page.locator(".ML__keyboard .MLK__layer.is-visible");
  const values: string[] = [];
  await inTurn(keys, async (key) => {
    if (typeof key === "string") {
      await press(page, key);
    } else if ("char" in key) await pressForeign(page, key.char);
    else if ("text" in key) await page.keyboard.insertText(key.text);
    else await layer.getByLabel(key.label, { exact: true }).click();
    values.push(await reportedLatex(mf));
  });
  return values;
};

type Row = { name: string; keys: Key[]; expected: string; loaded?: string };
const rowsOf = (cases: [name: string, keys: Key[], expected: string][]) =>
  cases.map(([name, keys, expected]): Row => ({ name, keys, expected }));

/**
 * Types each row's keys into `mf`, emptied or set to the row's `loaded`
 * first. Returns a line for each row that is outside the grammar after one of
 * its keys, or doesn't end as `expected`.
 */
const failedRows = async (page: Page, mf: Locator, rows: Row[]) => {
  const failed: string[] = [];
  await inTurn(rows, async ({ name, keys, expected, loaded }) => {
    await reset(page, mf, loaded);
    const values = await valuesWhileTyping(page, mf, keys);
    const outside = values.filter((latex) => !isInGrammar(latex));
    if (outside.length > 0) failed.push(`${name}: outside with ${outside}`);
    if (values.at(-1) !== expected) {
      failed.push(`${name}: got ${values.at(-1)}, wanted ${expected}`);
    }
  });
  return failed;
};

test("A key whose text the grammar refuses changes nothing", async ({
  page,
  prepareScene,
}) => {
  const cases: [name: string, keys: Key[], expected: string][] = [
    // In text mode the "y" would be text; a prime would be a superscript.
    ["in math mode: a quote, a prime, # and ~", keysOf("x\"'#~y"), "xy"],
    // A limit, not a goal: undoing the "#" ends MathLive's run of shortcut
    // letters, so these are the letters and not \sin.
    ["in math mode: a # within a shortcut", keysOf("si#n"), "sin"],
    // MathLive's default binding switches to text mode, where "y" would be
    // text.
    ["in math mode: shift+alt+T", ["Shift+Alt+KeyT", "y"], "y"],
    // In math mode the "z" would follow the text.
    [
      "in text: punctuation, and the caret stays in the text",
      [...keysOf("otherwise"), "*", "z"],
      String.raw`\text{otherwisez}`,
    ],
    [
      "in text: a space on either side of a space",
      [...keysOf("otherwise  x"), "ArrowLeft", " ", "ArrowLeft", " "],
      String.raw`\text{otherwise x}`,
    ],
    [
      "in math mode: a space just before text",
      [...keysOf("otherwise"), "Home", " "],
      String.raw`\text{otherwise}`,
    ],
    [
      "in math mode: a space one atom after text",
      ["y", "Home", ...keysOf("otherwise"), "ArrowRight", " "],
      String.raw`\text{otherwise}y`,
    ],
    // Undone: MathLive writes set-builder notation, "\,\middle{\vert}\,".
    [
      "a bar directly inside braces, and the caret stays there",
      keysOf("{x|y"),
      String.raw`\left\lbrace xy\right\rbrace`,
    ],
    [
      "a bar directly inside braces, before a fraction",
      [...keysOf("{1/2"), "Home", "ArrowRight", "|", "y"],
      String.raw`\left\lbrace y\frac12\right\rbrace`,
    ],
  ];
  const mf = await focusEmptyCoords(page, prepareScene);
  expect(await failedRows(page, mf, rowsOf(cases))).toEqual([]);
});

test("A foreign key's Greek letter lands, and a * is written as \\cdot", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  // "x*y" comes from an input method all at once.
  const keys = [foreign("γ"), "*", inserted("x*y")];
  const values = await valuesWhileTyping(page, mf, keys);
  expect(values.at(-1)).toBe(String.raw`\gamma\cdot x\cdot y`);
});

// MathLive alone writes a "²" as the four symbols of "^{2}": each Backspace is
// refused, and the "_1" gives "x^21".
test("A superscript character is one script, as a typed ^2 is", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  // The first Backspace moves the caret into the script.
  const edits = ["Backspace", "Backspace", "3"];
  const cases: [name: string, keys: Key[], expected: string][] = [
    ["inserted, then deleted", ["x", inserted("²"), ...edits], "x^3"],
    ["then given a subscript", ["x", foreign("²"), "_", "1"], "x_1^2"],
    // A limit, not a goal: MathLive announces the "¹" and the "²" apart, and
    // the second script is refused.
    ["two in one insert, which is undone", ["x", inserted("a¹²"), "y"], "xy"],
  ];
  expect(await failedRows(page, mf, rowsOf(cases))).toEqual([]);
});

test("A * with no keydown reaches the scene", async ({
  page,
  prepareScene,
}) => {
  const coords = String.raw`\left\lbrack1,2,3\right\rbrack`;
  const mf = await focusCoords(page, prepareScene, coords);
  await page.keyboard.press("End");
  await expectNoError(mf);
  await page.keyboard.insertText("*");
  // The field's error is read from the scene's copy of its value.
  await expectError(mf);
});

/** The region a field's notices show in. */
const notices = (page: Page) => page.getByRole("region", { name: "Notices" });

test.describe("The notice beside the field", () => {
  test("says what was refused", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const IN_TEXT =
      "Text here can hold only the letters a–z, digits and spaces.";
    // No two in a row say the same.
    const cases: [keys: Key[], message: string][] = [
      [[foreign("é")], "“é” can’t go here."],
      // Typed for "'" where punctuation is made curly.
      [
        [inserted("’")],
        "Primes aren’t supported. For a derivative, type diff.",
      ],
      // MathLive writes it as "\#".
      [["#"], "“#” can’t go here."],
      [[...keysOf("otherwise"), "*"], IN_TEXT],
      [[...keysOf("x^2"), foreign("²")], "“²” can’t go here."],
      [
        [foreign("×")],
        "For a product, type *. For a cross product, type cross(a,b).",
      ],
      [["'"], "Primes aren’t supported. For a derivative, type diff."],
      // A deletion, which would leave two exponents side by side.
      [
        [
          ...keysOf("sqrtx^2"),
          "ArrowRight",
          "ArrowRight",
          "^",
          "3",
          "Home",
          "Delete",
        ],
        "That edit isn’t supported here, so it was undone.",
      ],
    ];
    await inTurn(cases, async ([keys, message]) => {
      await reset(page, mf);
      await valuesWhileTyping(page, mf, keys);
      await expect(notices(page)).toHaveText(message);
    });
  });

  test("doesn't show for a second space or a backslash", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const spaces = [" ", " ", inserted(" ")];
    await valuesWhileTyping(page, mf, [
      "\\",
      ...keysOf("otherwise"),
      "\\",
      ...spaces,
    ]);
    await expect(notices(page)).toHaveText("");
  });

  test("closes when the field loses focus", async ({ page, prepareScene }) => {
    await focusEmptyCoords(page, prepareScene);
    await page.keyboard.press("'");
    await expect(notices(page)).toHaveText(/^Primes/);
    await page.keyboard.press("Tab");
    // Well before it would close by itself.
    await expect(notices(page)).toHaveText("", { timeout: 2000 });
  });
});

test("After each key of a sequence the field is inside the grammar", async ({
  page,
  prepareScene,
}) => {
  const sequences: [name: string, keys: string[], expected: string][] = [
    [
      "a function, a fence, a product, a power and a fraction",
      keysOf("sin(pi*x)^2/3"),
      String.raw`\sin\frac{\left(\pi\cdot x\right)^2}{3}`,
    ],
    [
      "an array with a subscript",
      keysOf("[1,2,x_1]+1"),
      String.raw`\left\lbrack1,2,x_1\right\rbrack+1`,
    ],
    // Stock MathLive leaves a "(" typed after a decimal number plain, here
    // straight after a function, where the grammar refuses one.
    [
      "a function's parenthesis after a decimal number",
      keysOf("2.5cos(2x)+1"),
      String.raw`2.5\cos\left(2x\right)+1`,
    ],
    [
      "a parenthesis after a decimal number, closed from inside a superscript",
      keysOf("0.5(x^a)+1"),
      String.raw`0.5\left(x^{a}\right)+1`,
    ],
    // MathLive alone rewrites it as "1\times10^{3}" at the "+".
    ["a number with an exponent", keysOf("1e3+"), "1e3+"],
    [
      "a root over bars",
      [...keysOf("sqrtx"), "ArrowRight", ...keysOf("/|y|")],
      String.raw`\frac{\sqrt{x}}{\left|y\right|}`,
    ],
    [
      "a cases, filled and extended",
      [
        ...keysOf("casesx^2"),
        "Tab",
        ...keysOf("x<=0"),
        "Tab",
        ...keysOf("e^-x"),
        "Enter",
        ...keysOf("1/2"),
      ],
      String.raw`\begin{cases}x^2 & x\le0\\ \frac12 & \placeholder{}\\ e^{-x} & \text{otherwise}\end{cases}`,
    ],
    [
      "a function's parenthesis typed directly inside bars",
      keysOf("|sin(x)|+1"),
      String.raw`\left|\sin\left(x\right)\right|+1`,
    ],
    [
      "relations and a logical operator",
      keysOf("f(x,y)=x<=yandy!=0"),
      String.raw`f\left(x,y\right)=x\le y\operatorname{\mathrm{and}}y\ne0`,
    ],
    [
      "a derivative template, an accent and a named function",
      [
        ...keysOf("pdifff"),
        "Tab",
        "x",
        "ArrowRight",
        ...keysOf("*thetahat*abs(x)"),
      ],
      String.raw`\frac{\partial f}{\partial x}\cdot\hat{\theta}\cdot\operatorname{\mathrm{abs}}\left(x\right)`,
    ],
    [
      "text typed on after a shortcut",
      keysOf("otherwise if x"),
      String.raw`\text{otherwise if x}`,
    ],
    // Each deletion alone would leave the two spaces side by side.
    [
      "a letter between two spaces in text removed by Backspace, and one by Delete",
      [
        ...keysOf("otherwise a b c"),
        "ArrowLeft",
        "ArrowLeft",
        "Backspace",
        "ArrowLeft",
        "ArrowLeft",
        "Delete",
      ],
      String.raw`\text{otherwise c}`,
    ],
    [
      "a bar in parentheses inside braces",
      keysOf("{(x|"),
      String.raw`\left\lbrace\left(x\left|\right|\right)\right\rbrace`,
    ],
    [
      "a bar around a selection inside braces",
      [...keysOf("{xy"), "Shift+ArrowLeft", "|"],
      String.raw`\left\lbrace x\left|y\right|\right\rbrace`,
    ],
    [
      "a bar inside braces whose closing side is deleted",
      ["{", "x", "ArrowRight", "Backspace", "|"],
      String.raw`\left\lbrace x\left|\right|\right.`,
    ],
  ];
  const mf = await focusEmptyCoords(page, prepareScene);
  expect(await failedRows(page, mf, rowsOf(sequences))).toEqual([]);
});

test.describe("An edit that would leave the grammar", () => {
  const REFUSED = inserted("é");
  // The app writes "²" as "^{2}", a second superscript here.
  const SQUARED = inserted("²");

  const undone: Row[] = [
    {
      name: "a second superscript",
      keys: [...keysOf("x^2"), SQUARED, "y"],
      expected: "x^2y",
    },
    // MathLive's undo step there is the "x", not the empty field.
    {
      name: "a character in a field just emptied",
      keys: ["x", "Backspace", foreign("é"), "y"],
      expected: "y",
    },
    {
      name: "a character with no keydown after a move, and the caret stays there",
      keys: [...keysOf("ab"), "ArrowLeft", REFUSED, "c"],
      expected: "acb",
    },
    // In Firefox this text arrives as a composition, with no keydown, and
    // MathLive deletes the selection as the composition starts.
    {
      name: "a character over a selection, and the selection stays",
      keys: [...keysOf("x+y"), "Shift+ArrowLeft", REFUSED],
      expected: "x+y",
    },
    {
      name: "a character in text, and the caret stays in the text",
      keys: [...keysOf("otherwise"), REFUSED, "z"],
      expected: String.raw`\text{otherwisez}`,
    },
    // MathLive reports no edit for "^".
    {
      name: "a character in the superscript just opened",
      keys: ["x", "^", foreign("é"), "2"],
      expected: "x^2",
    },
    // MathLive removes the placeholder at the keydown, as an edit of its own.
    {
      name: "a key on a placeholder, and the placeholder stays",
      keys: keysOf("1/~"),
      expected: String.raw`\frac{1}{\placeholder{}}`,
    },
    // MathLive sends no `beforeinput` for this ")", nor for the "n" below.
    {
      name: "a ) that would close a fence around a second superscript",
      keys: [...keysOf("(x^2"), "ArrowRight", "ArrowRight", ...keysOf("^3)")],
      expected: String.raw`\left(x^2\right)^3`,
    },
    {
      name: "a shortcut's conversion, with the letter that completes it",
      loaded: "(x",
      keys: ["Home", ...keysOf("sin")],
      expected: "si(x",
    },
  ];
  const redo: Row = {
    name: "redo after one leaves the field as it was",
    keys: [...keysOf("x^2"), SQUARED, "Control+y"],
    expected: "x^2",
  };
  const SCRIPTS = "x^2y^3";
  const afterY = ["End", ...Array(3).fill("ArrowLeft")];
  const deletions: Row[] = [
    {
      name: "Backspace between two scripts takes the second too",
      loaded: SCRIPTS,
      keys: [...afterY, "Backspace", "+"],
      expected: "x^2+",
    },
    {
      name: "one undo brings back what such a Backspace took",
      loaded: SCRIPTS,
      keys: [...afterY, "Backspace", "Control+z"],
      expected: SCRIPTS,
    },
    {
      name: "Backspace leaves the script where it can stay",
      loaded: "x^4",
      keys: ["Home", "ArrowRight", "Backspace", "y"],
      expected: "y^4",
    },
    {
      name: "a selection between two scripts takes the second too",
      loaded: "x_1+y_2",
      keys: [...afterY, ...Array(2).fill("Shift+ArrowLeft"), "Backspace"],
      expected: "x_1",
    },
    {
      name: "a selection that ends just inside the second script takes it",
      loaded: "x_1+y_2",
      keys: [
        ...afterY.slice(0, -1),
        ...Array(3).fill("Shift+ArrowLeft"),
        "Backspace",
      ],
      expected: "x_1",
    },
    // MathLive's Delete takes the script itself, but not in a fraction.
    {
      name: "Delete between two scripts in a fraction takes the second too",
      loaded: String.raw`\frac{x^2y^3}{2}`,
      keys: ["Home", ...Array(5).fill("ArrowRight"), "Delete"],
      expected: String.raw`\frac{x^2}{2}`,
    },
    {
      name: "a word selected between two spaces in text takes a space too",
      keys: [
        ...keysOf("otherwise b c"),
        "ArrowLeft",
        "ArrowLeft",
        "Shift+ArrowLeft",
        "Backspace",
      ],
      expected: String.raw`\text{otherwise c}`,
    },
    {
      name: "a deletion that can't take a script is undone",
      loaded: String.raw`\sqrt{x^2}^3`,
      keys: ["Home", "Delete"],
      expected: String.raw`\sqrt{x^2}^3`,
    },
  ];
  test("is undone, or takes what follows it too", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const rows = [...undone, redo, ...deletions];
    expect(await failedRows(page, mf, rows)).toEqual([]);
  });

  // MathLive sends no event for the empty script a "_" adds.
  test("is undone at the next key if MathLive doesn't report it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const keys = [...keysOf("x_1"), "ArrowRight", SQUARED, "_", "3"];
    const values = await valuesWhileTyping(page, mf, keys);
    expect(values.slice(-2)).toEqual(["x_1_{}^2", "x_1^23"]);
  });

  // In a field with no history: MathLive treats its first undo step apart.
  test("leaves undo to step back from the edit before it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const values = await valuesWhileTyping(page, mf, [
      "x",
      REFUSED,
      "Control+z",
    ]);
    expect(values).toEqual(["x", "x", ""]);
  });

  test("is undone as the field loses focus, which stays where it went", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await page.keyboard.press("x");
    await mf.evaluate((el) => {
      const next = document.createElement("input");
      next.ariaLabel = "Next";
      document.body.append(next);
      // Before MathLive reports the edit, from its timer.
      el.addEventListener("beforeinput", () =>
        queueMicrotask(() => next.focus()),
      );
    });
    await page.keyboard.insertText("é");
    expect(await reportedLatex(mf)).toBe("x");
    // A `focus()` of a math field takes effect some frames later.
    await page.waitForTimeout(200);
    await expect(page.getByLabel("Next")).toBeFocused();
  });

  test("is allowed in a field loaded outside it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusStoredCoords(page, prepareScene, "2*t");
    await valuesWhileTyping(page, mf, ["End", "y"]);
    expect(await reportedLatex(mf)).toBe("2*ty");
  });

  test("takes no other key with it while the page is busy", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    // Stands in for a scene slow to evaluate: MathLive reports an edit from a
    // timer, which then runs after the next key.
    await page.evaluate(() => {
      document.addEventListener("input", () => {
        const end = performance.now() + 60;
        while (performance.now() < end);
      });
    });
    // Sent without waiting for each other. No chords: their keys would mix.
    await Promise.all([
      page.keyboard.press("x"),
      pressForeign(page, "é"),
      ...keysOf("y-1").map((key) => page.keyboard.press(key)),
    ]);
    await expect.poll(() => reportedLatex(mf)).toBe("xy-1");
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

// Among a name's letters a typed "t" writes
// \operatorname{\mathrm{ab}\mathrm{t}\mathrm{s}}, outside the grammar. Keys
// that cross, select or delete a name take it whole because the caret has no
// stop inside it, not because deleting one letter would be wrong.
test.describe("The caret stays out of a function's name", () => {
  const LOADED = String.raw`2+\operatorname{norm}\left(x\right)`;
  // "floor" is typed through the app's shortcut.
  const TYPED = keysOf("2+floor(x");
  const typed = String.raw`\operatorname{\mathrm{floor}}`;

  const cases: Row[] = [
    {
      name: "Right from before a name with a script enters the script",
      keys: [...keysOf("floor^2"), "Home", "ArrowRight", "y"],
      expected: String.raw`${typed}^{y2}`,
    },
    {
      name: "Left from the start of a name's script crosses the name",
      keys: [...keysOf("floor^2"), "ArrowLeft", "ArrowLeft", "y"],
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
      keys: [...keysOf("2+floor"), "Alt+Backspace"],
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
    // The selection's moving end is its left one, which only its direction says.
    {
      name: "Shift+Left twice from after a name takes in what is before it too",
      keys: [...keysOf("2+floor"), "Shift+ArrowLeft", "Shift+ArrowLeft", "y"],
      expected: "2y",
    },
    {
      name: "Shift+Left out of a name's script takes in the name and its script",
      keys: [...keysOf("floor^2"), "Shift+ArrowLeft", "Shift+ArrowLeft", "y"],
      expected: "y",
    },
    {
      name: "Shift+Right over a name in another name's script takes in the inner name only",
      loaded: String.raw`\operatorname{norm}^{2\operatorname{sign}\left(x\right)}`,
      keys: ["Home", "ArrowRight", "ArrowRight", "Shift+ArrowRight", "y"],
      expected: String.raw`\operatorname{\mathrm{norm}}^{2y\left(x\right)}`,
    },
  ];
  test("so keys cross, select and delete the name whole", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    expect(await failedRows(page, mf, cases)).toEqual([]);
  });

  // A loaded value leaves the caret at its end without a selection-change.
  test("Left crosses a name that ends a loaded field", async ({
    page,
    prepareScene,
  }) => {
    const loaded = String.raw`2+\operatorname{norm}`;
    const mf = await focusCoords(page, prepareScene, loaded);
    await pressAll(page, ["End", "ArrowLeft", "y"]);
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`2+y\operatorname{norm}`);
  });

  // The field's error is read from the scene's copy of its value.
  test("A name removed by Alt+Backspace is removed from the scene's value too", async ({
    page,
    prepareScene,
  }) => {
    const coords = String.raw`\left\lbrack1,2,3\right\rbrack`;
    const mf = await focusCoords(page, prepareScene, coords);
    await pressAll(page, ["End", ...keysOf("floor")]);
    await expectError(mf);
    await page.keyboard.press("Alt+Backspace");
    await expectNoError(mf);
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
      keysOf("y2+(^").map((key) => ({ stop, key })),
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
});

test("The virtual keyboard's bracket keys type what the physical keys do", async ({
  page,
  prepareScene,
}) => {
  const cases: [name: string, keys: Key[], expected: string][] = [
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
      "in text each is undone, and the caret stays in the text",
      [...keysOf("otherwise"), ...keysOf("()[]").map(virtual), "z"],
      String.raw`\text{otherwisez}`,
    ],
  ];
  const mf = await focusEmptyCoords(page, prepareScene);
  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  expect(await failedRows(page, mf, rowsOf(cases))).toEqual([]);
});

// The app hands MathLive's own page back to it, which MathLive's docs don't
// say it takes.
test("The virtual keyboard's Greek page types letters, and capitals with shift", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  const layer = page.locator(".ML__keyboard .MLK__layer.is-visible");
  await layer.getByText("αβγ").click();
  const pressLetter = (letter: string) =>
    layer.locator(".MLK__keycap", { hasText: letter }).click();
  await pressLetter("α");
  await layer.locator(".shift").click();
  await pressLetter("Ω");
  await expect.poll(() => reportedLatex(mf)).toBe(String.raw`\alpha\Omega`);
});

test.describe("Text pasted into a math field", () => {
  /**
   * Copies and pastes `text` with the keyboard, as a person does. The copy
   * carries `text` in place of the field's own: only Chromium lets a page be
   * granted the clipboard.
   */
  const paste = async (page: Page, text: string) => {
    await page.evaluate((t) => {
      window.addEventListener(
        "copy",
        (event) => {
          event.clipboardData?.setData("text/plain", t);
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        { capture: true, once: true },
      );
    }, text);
    await page.keyboard.press("ControlOrMeta+c");
    await page.keyboard.press("ControlOrMeta+v");
  };

  test("is rewritten into the grammar's spelling", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const cases: [pasted: string, expected: string][] = [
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
      // Only its backticks are outside the grammar.
      ["`\\left(x\\right)^2`", String.raw`\left(x\right)^2`],
      // Inside the grammar as it is; fenced, the pair would cross the "&".
      [
        String.raw`\begin{cases}(1&t>0)\end{cases}`,
        String.raw`\begin{cases}(1&t>0)\end{cases}`,
      ],
      // As SymPy writes it.
      [
        String.raw`e^{2} \cos{\left(t \right)}`,
        String.raw`e^2\cos\left(t\right)`,
      ],
      // As Wikipedia's formulas are copied.
      [
        String.raw`{\displaystyle {\frac {t+1}{2}}+1}`,
        String.raw`\left(\frac{t+1}{2}\right)+1`,
      ],
      // As SymPy writes a product, and a row's spacing from a document.
      ["2 x y + z 3", String.raw`2x\cdot y+z\cdot3`],
      [
        String.raw`\begin{cases} t & t > 0 \\[4pt] 1 & t < 0 \end{cases}`,
        String.raw`\begin{cases}t & t>0\\ 1 & t<0\end{cases}`,
      ],
      // MathLive would keep text pasted into an empty field as it came.
      ["a + b", "a+b"],
    ];
    await inTurn(cases, async ([pasted, expected]) => {
      await reset(page, mf);
      await paste(page, pasted);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
      expect(isInGrammar(expected)).toBe(true);
    });
  });

  // No browser this suite runs is such a one, so the constructor is replaced.
  test("is inserted as it is, and stays, where a new paste event can carry no text", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await page.evaluate(() => {
      window.ClipboardEvent = new Proxy(ClipboardEvent, {
        construct: (Native, [type]) => new Native(type),
      });
    });
    await page.keyboard.press("x");
    await paste(page, "é*2");
    await expect.poll(() => reportedLatex(mf)).toBe("xé*2");
  });

  test("replaces a selection, leaves the caret after it, and is one undo step", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [...keysOf("x+y"), "ArrowLeft", "Shift+ArrowLeft"]);
    await paste(page, "*(t)");
    const pasted = String.raw`x\cdot\left(t\right)y`;
    await expect.poll(() => mf.evaluate(getLatex)).toBe(pasted);
    await page.keyboard.press("2");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`x\cdot\left(t\right)2y`);
    await press(page, "Control+z");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(pasted);
    await press(page, "Control+z");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("x+y");
  });

  // MathLive undoes an `insert` together with the typing beside it.
  test("is its own undo step, straight after typing", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await page.keyboard.press("x");
    await paste(page, "2*t");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`x2\cdot t`);
    const undos = ["+", "Control+z", "Control+z"];
    expect(await valuesWhileTyping(page, mf, undos)).toEqual([
      String.raw`x2\cdot t+`,
      String.raw`x2\cdot t`,
      "x",
    ]);
  });

  // Setting the field's whole value would close the open parenthesis around
  // everything after it.
  test("leaves a parenthesis typed before it open, for a ) typed after it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [...keysOf("a+b"), "Home", "("]);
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
    await paste(page, String.raw`\mathrm{e}^(2 t)`);
    // In MathLive's spelling, which has no idle space.
    const rewritten = String.raw`\mathrm{e}^{\left(2t\right)}`;
    await expect.poll(() => mf.evaluate(getLatex)).toBe(rewritten);
    expect(isInGrammar(rewritten)).toBe(false);
    await page.keyboard.press("y");
    expect(await reportedLatex(mf)).toBe(`${rewritten}y`);
  });

  // The field shows no braces, so an error about them could not be acted on.
  test("loses its extra braces once an edit removes what kept it outside the grammar", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await paste(page, String.raw`\sin{x}×2`);
    await expect.poll(() => reportedLatex(mf)).toBe(String.raw`\sin{x}\times2`);
    await pressAll(page, ["ArrowLeft", "Backspace"]);
    await expect
      .poll(() => reportedLatex(mf))
      .toBe(String.raw`\sin\left(x\right)2`);
    await page.keyboard.press("y");
    expect(await reportedLatex(mf)).toBe(String.raw`\sin\left(x\right)y2`);
  });

  // MathLive reads text between backticks as AsciiMath. Upstream (0.111.4) throws
  // on this text, and then reports no edit again: the field shows what is typed
  // and the scene keeps the old math. Our fork's fix must survive its updates.
  test("reaches the scene when it is a Markdown code block, as do later edits", async ({
    page,
    prepareScene,
  }) => {
    const coords = String.raw`\left\lbrack1,2,3\right\rbrack`;
    const mf = await focusCoords(page, prepareScene, coords);
    await pressAll(page, ["End", "Shift+Home"]);
    await expectNoError(mf);
    await paste(page, "```latex\n\\sin{x}\n```");
    // The field's error is read from the scene's copy of its value.
    await expectError(mf);
    await pressAll(page, [
      "End",
      "Shift+Home",
      ...keysOf("[4,5,6]").map(chord),
    ]);
    await expectNoError(mf);
  });

  // Compared with the text less its padding, `é` would count as not rewritten,
  // and go in with the padding.
  test("loses the space around it, outside the grammar too", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await paste(page, "  é  ");
    await expect.poll(() => reportedLatex(mf)).toBe("é");
  });

  // MathLive keeps text that replaces a whole value as it came, like text
  // pasted into an empty field: stored so, an error would be about a space
  // that the field doesn't show.
  test("goes in as MathLive spells it, over a whole value too", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [...keysOf("x+y"), "Shift+Home"]);
    await paste(page, "a + é");
    await expect.poll(() => reportedLatex(mf)).toBe("a+é");
  });

  // The hidden field that spells a paste is a new one each time. One that has
  // held a `\begin{align}` puts all later text inside it, and the "x" would be
  // lost to `\begin{align}+a+b & \end{align}`.
  test("is spelled the same after a pasted align", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await page.keyboard.press("x");
    await paste(page, String.raw`\begin{align} u &= 1 \\ v &= 2 \end{align}`);
    await expect.poll(() => reportedLatex(mf)).toContain("align");
    await press(page, "Control+z");
    await expect.poll(() => reportedLatex(mf)).toBe("x");
    await paste(page, "+ a + b");
    await expect.poll(() => reportedLatex(mf)).toBe("x+a+b");
  });

  // MathLive sends each paste to the field again, in an event of its own.
  // Respelled each time, this one would go in as `\href{}`.
  test("goes in when its second spelling would differ from its first", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await paste(page, String.raw`\href{http://a.b}{y} + 1`);
    await expect.poll(() => reportedLatex(mf)).toBe(String.raw`\href{y}+1`);
  });

  // Respelled once in the field, which sets its whole value, the open
  // parenthesis would close, and the caret would be a place too far, for the
  // dropped `\displaystyle`: `\left(u+1x+z)y\right)`.
  test("loses its style before it goes in, so the caret and an open parenthesis stay", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await pressAll(page, [...keysOf("x+y"), "Home", "("]);
    await paste(page, String.raw`\displaystyle u + 1`);
    // Once the field has handled the paste, which MathLive reports a tick late.
    await expect.poll(() => reportedLatex(mf)).toContain("u+1");
    await pressAll(page, ["z", chord(")")]);
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\left(u+1z\right)x+y`);
  });

  test("can be reached by undo and redo from inside the grammar", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    // In MathLive's spelling before it goes in, so it is one undo step.
    await paste(page, "2 é + 1");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("2é+1");
    await pressAll(page, ["Shift+Home", "y"]);
    expect(await reportedLatex(mf)).toBe("y");
    await press(page, "Control+z");
    await expect.poll(() => reportedLatex(mf)).toBe("2é+1");
    await pressAll(page, ["Control+z", "Control+y"]);
    expect(await reportedLatex(mf)).toBe("2é+1");
  });

  // In Chrome the key's paste is an event MathLive sends to the field itself,
  // not to the element in focus.
  test.describe("by the virtual keyboard's Paste key", () => {
    const pasteByKey = async (page: Page, text: string) => {
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate((t) => navigator.clipboard.writeText(t), text);
      await page
        .locator(".ML__keyboard .MLK__layer.is-visible")
        .locator('[data-command*="pasteFromClipboard"]')
        .click();
    };
    test.beforeEach(({ browserName }) => {
      test.skip(
        browserName !== "chromium",
        "Only Chromium grants the clipboard",
      );
    });

    test("stays in the field", async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await page.getByRole("button", { name: "Enable math keyboard" }).click();
      await page.keyboard.press("x");
      await pasteByKey(page, "é");
      await expect.poll(() => reportedLatex(mf)).toBe("xé");
    });

    test("is rewritten, and reaches the scene", async ({
      page,
      prepareScene,
    }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await page.getByRole("button", { name: "Enable math keyboard" }).click();
      await pressAll(page, ["x", "Shift+Home"]);
      await expectError(mf);
      await pasteByKey(page, "[1,2,3]");
      await expect
        .poll(() => mf.evaluate(getLatex))
        .toBe(String.raw`\left[1,2,3\right]`);
      // The field's error is read from the scene's copy of its value.
      await expectNoError(mf);
    });
  });
});

test("One side of a loaded fence, deleted and retyped, gives the fence as loaded", async ({
  page,
  prepareScene,
}) => {
  const fences: [open: string, close: string, loaded: string][] = [
    ["(", ")", String.raw`\left(x+1\right)`],
    ["[", "]", String.raw`\left\lbrack x+1\right\rbrack`],
    ["{", "}", String.raw`\left\lbrace x+1\right\rbrace`],
    ["|", "|", String.raw`\left|x+1\right|`],
  ];
  const cases = fences.flatMap(([open, close, loaded]) => [
    {
      name: `the opening ${open}`,
      loaded,
      keys: ["Home", "ArrowRight", "Backspace", open],
    },
    { name: `the closing ${close}`, loaded, keys: ["End", "Backspace", close] },
  ]);
  const mf = await focusEmptyCoords(page, prepareScene);
  const failed: string[] = [];
  await inTurn(cases, async ({ name, loaded, keys }) => {
    await reset(page, mf, loaded);
    const values = await valuesWhileTyping(page, mf, keys);
    const retyped =
      values.every(isInGrammar) &&
      // The Backspace took the side away.
      values.at(-2) !== loaded &&
      values.at(-1) === loaded;
    if (!retyped) failed.push(`${name} of ${loaded}: got ${values}`);
  });
  expect(failed).toEqual([]);
});
