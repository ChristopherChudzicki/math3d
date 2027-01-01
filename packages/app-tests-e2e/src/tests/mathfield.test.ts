import type { Locator, Page } from "@playwright/test";
import type { MathfieldElement } from "@math3d/mathlive";
import { test } from "@/fixtures/users";
import { expect } from "@playwright/test";
import { SceneBuilder } from "@math3d/mock-api";
import AppPage from "@/utils/pages/AppPage";
import { focusEmptyCoords } from "@/utils/mathfield";
import { getByFieldLabel, getLatex } from "@/utils/selectors";

test("Typing arrays into an empty <math-field />", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("[1,2,3,]");
  await expect(mf).toHaveJSProperty(
    "value",
    String.raw`\left\lbrack1,2,3,\right\rbrack`,
  );
});

test.describe("A closing bracket typed inside a fraction, root or script", () => {
  const cases = [
    [
      "closes the nearest of two brackets",
      "[(1/2)+",
      String.raw`\left\lbrack\left(\frac12\right)+\right\rbrack`,
    ],
    [
      "steps out of a script and a fraction at once",
      "[1/x^a]+",
      String.raw`\left\lbrack\frac{1}{x^{a}}\right\rbrack+`,
    ],
    [
      "closes the bracket around a root",
      "[sqrt2]+",
      String.raw`\left\lbrack\sqrt2\right\rbrack+`,
    ],
    [
      "closes each function call in an array",
      "[cos(t/2),sin(t/2),1]",
      String.raw`\left\lbrack\cos\left(\frac{t}{2}\right),\sin\left(\frac{t}{2}\right),1\right\rbrack`,
    ],
  ];
  cases.forEach(([name, typed, expected]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await mf.pressSequentially(typed);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
    });
  });
});

test.describe("Non-ASCII input is written as commands", () => {
  test("keeps the caret where it was", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    // A "γ" set this way stays as it is until a keystroke rewrites the value.
    await mf.evaluate((el: MathfieldElement) => {
      el.setValue(String.raw`\frac{1}{γ}+x`);
      el.executeCommand("moveToMathfieldEnd");
    });
    await mf.press("ArrowLeft");
    await mf.press("2");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\frac{1}{\gamma}+2x`);
    // Lands before "x" only if the rewrite kept the caret.
    await mf.press("3");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\frac{1}{\gamma}+23x`);
  });

  // MathLive itself keeps a letter typed into an empty field as it came.
  test("a letter typed into an empty field; undo and redo step past the rewrite", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    const run = (command: "undo" | "redo") =>
      mf.evaluate((e, c) => (e as MathfieldElement).executeCommand(c), command);
    await mf.pressSequentially("γ");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`\gamma`);
    await run("undo");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("");
    await run("redo");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`\gamma`);
  });
});

test.describe("A field is written to only when its value changes or it reports an edit", () => {
  // MathLive fires no input event for the empty "^{}", so the field holds an
  // edit the scene has not seen while the slider re-renders the surface,
  // whose left-hand side uses the slider's default name `T`.
  test("An exponent typed while a slider animates stays where it was typed", async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    const folder = scene.folder();
    folder.variableSlider({ isAnimating: "true" });
    folder.implicitSurface({
      description: "SomeSurface",
      lhs: { type: "function", params: ["x", "y", "z"], rhs: "T+x" },
    });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}`);
    const app = new AppPage(page);
    const item = await app.getUniqueItemSettings({
      description: "SomeSurface",
    });
    const mf = item.field("Left-hand side");
    await mf.click();
    await mf.press("Home");
    await mf.press("ArrowRight");
    await mf.press("^");
    const slider = page.getByRole("slider", { name: "Value" });
    const before = await slider.inputValue();
    await expect(slider).not.toHaveValue(before);
    await mf.press("2");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("T^2+x");
  });

  test("A comma typed into a parameter name is removed from its field", async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    scene.folder().implicitSurface({ description: "SomeSurface" });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}`);
    const app = new AppPage(page);
    const item = await app.getUniqueItemSettings({
      description: "SomeSurface",
    });
    const mf = item.field("Name for 1st parameter");
    await mf.click();
    await mf.press("End");
    await mf.press(",");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("x");
  });
});

test("Typing an inline shortcut inserts its LaTeX", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  // An app shortcut, not one of MathLive's defaults.
  await mf.pressSequentially("rescale");
  await expect
    .poll(() => mf.evaluate(getLatex))
    .toBe(String.raw`\operatorname{rescale}`);
});

test("Typing a variant Greek letter's name inserts its command", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("varphi");
  await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`\varphi`);
});

test.describe("Typing a letter, then an accent's name, accents the letter", () => {
  const cases = [
    ["the caret ends after the accent", "ehatx", String.raw`\hat{e}x`],
    ["a subscript goes after it", "ehat_r", String.raw`\hat{e}_{r}`],
    [
      "a Greek letter keeps its whole name",
      "phihat+varphihat",
      String.raw`\hat{\phi}+\hat{\varphi}`,
    ],
  ];
  cases.forEach(([name, keys, latex]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await mf.pressSequentially(keys);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(latex);
    });
  });

  test("undo turns it back into letters", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("what");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`\hat{w}`);
    await mf.evaluate((e) => (e as MathfieldElement).executeCommand("undo"));
    await expect.poll(() => mf.evaluate(getLatex)).toBe("what");
  });
});

test("Nothing enters LaTeX command mode; \\ types nothing", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("a\\b");
  await expect.poll(() => mf.evaluate(getLatex)).toBe("ab");
  const mode = await mf.evaluate((e) => {
    const field = e as MathfieldElement;
    field.executeCommand(["switchMode", "latex"]);
    return field.mode;
  });
  expect(mode).toBe("math");
});

test("Typing ihat after an exponent inserts the unit vector", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("t^2ihat");
  await expect.poll(() => mf.evaluate(getLatex)).toBe(String.raw`t^2\hat{i}`);
});

test.describe("Typing a function name inserts the bare function", () => {
  const cases = [
    ["sin(x)", String.raw`\sin\left(x\right)`],
    ["cos(x)+sin(x)", String.raw`\cos\left(x\right)+\sin\left(x\right)`],
    ["sinh", String.raw`\sinh`],
    ["arcsinh", String.raw`\operatorname{arcsinh}`],
    ["abs(x)", String.raw`\operatorname{\mathrm{abs}}\left(x\right)`],
    ["sin 2x", String.raw`\sin2x`],
    ["heaviside(x)", String.raw`\theta_{H}\left(x\right)`],
  ];
  cases.forEach(([typed, expected]) => {
    test(typed, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await mf.pressSequentially(typed);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
    });
  });
});

test.describe("Typing relations and logic inserts their symbols", () => {
  const cases = [
    ["x<=0", String.raw`x\le0`],
    ["x>=0", String.raw`x\ge0`],
    ["x!=0", String.raw`x\ne0`],
    ["x>0 and y<1", String.raw`x>0\operatorname{\mathrm{and}}y<1`],
    ["x>yory<1", String.raw`x>y\operatorname{\mathrm{or}}y<1`],
    ["not x", String.raw`\operatorname{\mathrm{not}}x`],
    // Shortcuts containing "or" still win when they're completed.
    ["norm", String.raw`\operatorname{norm}`],
    ["floor", String.raw`\operatorname{floor}`],
    ["otherwise", String.raw`\text{otherwise}`],
  ];
  cases.forEach(([typed, expected]) => {
    test(typed, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await mf.pressSequentially(typed);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
    });
  });

  test("undo turns a shortcut back into letters", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("color");
    // Typing splits the name: a limit, not a goal. A shortcut that left
    // longer names whole would change this precondition.
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`col\operatorname{\mathrm{or}}`);
    // What Cmd+Z or Ctrl+Z does; MathLive binds one or the other by platform.
    await mf.evaluate((e) => (e as MathfieldElement).executeCommand("undo"));
    await expect.poll(() => mf.evaluate(getLatex)).toBe("color");
  });
});

/** The default scene's surface's color map field, caret at its start. */
const focusDefaultColorMap = async (page: Page) => {
  await page.goto(`/`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({
    description: "Explicit Surface",
  });
  // A long press opens the color dialog.
  await item.root.getByRole("button", { name: "Show Graphic" }).click({
    delay: 700,
  });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Color Map" }).click();
  const mf = getByFieldLabel(dialog, "Color Expression", { exact: true });
  await mf.click();
  await mf.evaluate((e) =>
    (e as MathfieldElement).executeCommand("moveToMathfieldStart"),
  );
  return mf;
};

test("Editing the default color map keeps its parentheses", async ({
  page,
}) => {
  const mf = await focusDefaultColorMap(page);
  await page.keyboard.press("End");
  // MathLive re-serializes only on an edit; before one, value echoes the stored LaTeX.
  await mf.pressSequentially("+0");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");

  await expect
    .poll(() => mf.evaluate(getLatex))
    .toBe(
      String.raw`\operatorname{mod}\left(\operatorname{\mathrm{rescale}}_{z}\left(z\right),1\right)`,
    );
});

test("Typing ')' closes a '(' typed before existing content", async ({
  page,
}) => {
  const mf = await focusDefaultColorMap(page);
  // Slow enough for React to render between keys, as it does for a person typing.
  await mf.pressSequentially("(z)", { delay: 100 });
  await expect
    .poll(() => mf.evaluate(getLatex))
    .toBe(
      String.raw`\left(z\right)\operatorname{mod}\left(\operatorname{\mathrm{rescale}}_{z}\left(z\right),1\right)`,
    );
});

const activeElement = (page: Page) =>
  page.evaluate(() => document.activeElement?.tagName);

test("Toggling keyboard visibility auto-focuses a math-field and shows virtual keyboard when focused", async ({
  page,
}) => {
  await page.goto(`/`);
  await expect(activeElement(page)).resolves.toBe("BODY");
  const toggler = page.getByRole("button", { name: "Enable math keyboard" });
  await expect(toggler).toHaveAttribute("aria-pressed", "false");
  /**
   * Turn "auto-expand" ON
   */
  await toggler.click();

  // Arrow points "down" now
  await expect(toggler).toHaveAttribute("aria-pressed", "true");
  // Toggling the keyboard should auto-focus a mathfield
  await expect(activeElement(page)).resolves.toBe("MATH-FIELD");
  await expect(page.locator(".ML__keyboard")).toBeVisible();

  // Clicking away should hide the virtual keyboard
  await page.getByTestId("scene").click();
  await expect(page.locator(".ML__keyboard")).toBeHidden();

  // Clicking on the math-field should show the virtual keyboard
  await page.locator("math-field").first().click();
  await expect(page.locator(".ML__keyboard")).toBeVisible();

  // We add a CSS transition to the backdrop, so double check that it actually exists
  await expect(page.locator(".ML__keyboard > .MLK__backdrop")).toBeVisible();

  /**
   * Turn "auto-expand" OFF
   */
  await toggler.click();
  // Arrow points "up" now.
  await expect(toggler).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".ML__keyboard")).toBeHidden();
  await page.locator("math-field").first().click();
  await expect(page.locator(".ML__keyboard")).toBeHidden();
});

test("A math field and the math keyboard keep their light backgrounds when the browser prefers dark", async ({
  page,
}) => {
  await page.goto(`/`);
  const mf = page.locator("math-field").first();
  await mf.click();
  await mf.press("End");
  // With the caret in a fraction, MathLive shades the fraction.
  await mf.pressSequentially("+1/2");
  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  // Unfocused, the shading is transparent in light and dark alike.
  await expect(mf).toBeFocused();
  const background = (locator: Locator) =>
    locator.evaluate((el) => getComputedStyle(el).backgroundColor);
  const backgrounds = async () => ({
    shading: await background(mf.locator(".ML__contains-highlight")),
    keyboard: await background(page.locator(".ML__keyboard > .MLK__backdrop")),
  });

  await page.emulateMedia({ colorScheme: "light" });
  const light = await backgrounds();
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await backgrounds()).toEqual(light);
});

/** One of the keyboard's edit keys, beside undo and redo in its toolbar. */
const keyboardPasteKey = (page: Page) =>
  page
    .locator(".ML__keyboard .MLK__layer.is-visible")
    .locator('[data-command*="pasteFromClipboard"]');

test("A math field clicked while the math keyboard is on keeps focus, and the keyboard has its edit keys", async ({
  page,
}) => {
  await page.goto(`/`);
  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  // Turning the keyboard on focuses a field; start with none focused.
  await page.getByTestId("scene").click();
  const keyboard = page.locator(".ML__keyboard");
  await expect(keyboard).toBeHidden();

  const mf = page.locator("math-field").first();
  await mf.click();

  await expect(keyboard).toBeVisible();
  await expect(mf).toBeFocused();
  await expect(keyboardPasteKey(page)).toBeVisible();
});

test("The math keyboard turned on from a focused math field has its edit keys", async ({
  page,
}) => {
  await page.goto(`/`);
  const mf = page.locator("math-field").first();
  await mf.click();
  // MathLive focuses a clicked field a moment after the click.
  await expect(mf).toBeFocused();

  await page.getByRole("button", { name: "Enable math keyboard" }).click();

  await expect(keyboardPasteKey(page)).toBeVisible();
});

test("Escape leaves a math field in math mode and focused", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  await mf.pressSequentially("x");
  await page.keyboard.press("Escape");
  await mf.pressSequentially("y");

  await expect(mf).toHaveJSProperty("value", "xy");
  await expect(mf).toHaveJSProperty("mode", "math");
  await expect(mf).toBeFocused();
});

test("Escape in a settings popover's math field closes the popover", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().point({}, "the_point");
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ id: "the_point" });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  const zBias = getByFieldLabel(moreSettings.root, "Z-Bias", { exact: true });
  await zBias.click();
  await expect(zBias).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(moreSettings.root).toBeHidden();
});

test("Escape in a settings popover's cases field closes the popover", async ({
  page,
  prepareScene,
}) => {
  const scene = new SceneBuilder();
  scene.folder().point({}, "the_point");
  const key = await prepareScene(scene.json());
  await page.goto(`/${key}`);
  const app = new AppPage(page);
  const item = await app.getUniqueItemSettings({ id: "the_point" });
  const moreSettings = item.moreSettings();
  await moreSettings.opener().click();
  const zBias = getByFieldLabel(moreSettings.root, "Z-Bias", { exact: true });
  await zBias.click();
  await zBias.pressSequentially("cases");
  // The piece toolbar is open too; Escape still closes the settings.
  await expect(
    page.getByRole("button", { name: "Add piece below" }),
  ).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(moreSettings.root).toBeHidden();
});

/** The virtual keyboard's visible layer: "123" unless `switchTo` names another. */
const showVirtualKeyboard = async (page: Page, switchTo?: "f(x)") => {
  await page.getByRole("button", { name: "Enable math keyboard" }).click();
  const keyboard = page.locator(".ML__keyboard");
  await expect(keyboard).toBeVisible();
  if (switchTo) {
    await keyboard
      .locator(".layer-switch:visible", { hasText: switchTo })
      .first()
      .click();
  }
  return keyboard.locator(".MLK__layer.is-visible");
};

test("The virtual keyboard's ĵ and k̂ keys insert their unit vectors", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  const layer = await showVirtualKeyboard(page);
  const key = (label: string) => layer.getByLabel(label, { exact: true });
  const shift = layer.locator(".shift");

  await key(String.raw`\hat{j}`).click();
  await key(String.raw`\hat{k}`).click();
  await shift.click();
  await key(String.raw`\hat{j}`).click();
  await shift.click();
  await key(String.raw`\hat{k}`).click();

  await expect(mf).toHaveJSProperty(
    "value",
    String.raw`\hat{j}\hat{k}\hat{y}\hat{z}`,
  );
});

const TEMPLATE = String.raw`\begin{cases}\placeholder{} & \placeholder{}\\ \placeholder{} & \text{otherwise}\end{cases}`;

test("The virtual keyboard's relation and logic keys insert their commands", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  const layer = await showVirtualKeyboard(page, "f(x)");
  const expectKeyInserts = async (label: string, latex: string) => {
    await mf.evaluate((e) =>
      (e as MathfieldElement).executeCommand("deleteAll"),
    );
    await layer.getByLabel(label, { exact: true }).click();
    await expect(mf).toHaveJSProperty("value", latex);
  };

  // One key of each kind: a LaTeX key, and a labelled key that inserts a word.
  await expectKeyInserts(String.raw`\le`, String.raw`\le`);
  await expectKeyInserts("and", String.raw`\operatorname{and}`);
  await expectKeyInserts("cases", TEMPLATE);
});

test("The virtual keyboard's inverse hyperbolic keys insert their functions", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusEmptyCoords(page, prepareScene);
  const layer = await showVirtualKeyboard(page, "f(x)");
  // Each key gets an empty field: MathLive wraps adjacent operator names in \mathrm.
  const expectKeyInserts = async (fn: string) => {
    const latex = String.raw`\operatorname{${fn}}`;
    await mf.evaluate((e) =>
      (e as MathfieldElement).executeCommand("deleteAll"),
    );
    await layer.getByLabel(latex, { exact: true }).click();
    await expect(mf).toHaveJSProperty("value", latex);
  };

  await expectKeyInserts("arcsinh");
  await expectKeyInserts("arccosh");
  await expectKeyInserts("arctanh");
});

test.describe("Entering a piecewise function", () => {
  test('typing "cases" inserts the template, caret in the first value', async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("cases");
    await expect.poll(() => mf.evaluate(getLatex)).toBe(TEMPLATE);
    await mf.pressSequentially("x");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}x & \placeholder{}\\ \placeholder{} & \text{otherwise}\end{cases}`,
      );
  });

  test("text in a math field is the size of the app's text", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("otherwise");
    const textSize = await mf.evaluate((e) => {
      const text = e.shadowRoot?.querySelector(".ML__text");
      if (!text) throw new Error("No text atom");
      return getComputedStyle(text).fontSize;
    });
    const bodySize = await page.evaluate(
      () => getComputedStyle(document.body).fontSize,
    );
    expect(textSize).toBe(bodySize);
  });
});

/**
 * Sets the field's LaTeX and puts the caret just after the first atom whose
 * LaTeX is `after`.
 */
const setLatexWithCaret = async (mf: Locator, latex: string, after: string) => {
  await mf.evaluate(
    (e, [value, atom]) => {
      const field = e as MathfieldElement;
      field.value = value;
      // The app's field is controlled; tell it about the new value.
      field.dispatchEvent(new Event("input", { bubbles: true }));
      const offsets = Array.from({ length: field.lastOffset + 1 }, (_, i) => i);
      const offset = offsets.find(
        (o) => field.getElementInfo(o)?.latex === atom,
      );
      if (offset === undefined) throw new Error(`No atom ${atom}`);
      field.position = offset;
    },
    [latex, after],
  );
};

/** Right-clicks the first atom whose LaTeX is `atom`. */
const rightClickAtom = async (page: Page, mf: Locator, atom: string) => {
  const center = await mf.evaluate((e, latex) => {
    const field = e as MathfieldElement;
    const offsets = Array.from({ length: field.lastOffset + 1 }, (_, i) => i);
    const offset = offsets.find(
      (o) => field.getElementInfo(o)?.latex === latex,
    );
    const box =
      offset === undefined ? undefined : field.getElementInfo(offset)?.bounds;
    if (!box) throw new Error(`No atom ${latex}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, atom);
  await page.mouse.click(center.x, center.y, { button: "right" });
};

test.describe("Editing a piecewise function", () => {
  test("Tab moves to the start of a filled next cell", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "b",
    );
    await mf.press("Tab");
    await mf.pressSequentially("1");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\begin{cases}a & b\\ 1c & \text{otherwise}\end{cases}`);
  });

  test("letters typed after a Tab don't finish a shortcut begun before it", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("cases");
    await mf.pressSequentially("w");
    await mf.press("Tab");
    await mf.pressSequentially("hat");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}w & hat\\ \placeholder{} & \text{otherwise}\end{cases}`,
      );
  });

  test("Tab from inside a fraction goes to the condition", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}\frac{1}{x} & b\end{cases}`,
      "1",
    );
    await mf.press("Tab");
    await mf.pressSequentially("2");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\begin{cases}\frac{1}{x} & 2b\end{cases}`);
  });

  test("Tab from the last cell leaves the cases, then the field", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "c",
    );
    await mf.press("Tab");
    await mf.press("Tab");
    await mf.pressSequentially("+1");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}+1`);
    await mf.press("Tab");
    await expect(mf).not.toBeFocused();
    expect(
      await page.evaluate(() => document.activeElement !== document.body),
    ).toBe(true);
  });

  test("shift+Tab moves to the end of the previous cell", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "c",
    );
    await mf.press("Shift+Tab");
    await mf.pressSequentially("1");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\begin{cases}a & b1\\ c & \text{otherwise}\end{cases}`);
  });

  test("shift+Tab from the first cell leaves before the cases", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`x+\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "a",
    );
    await mf.press("Shift+Tab");
    await mf.pressSequentially("1");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`x+1\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("ctrl+Enter adds a piece below", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "a",
    );
    await mf.press("Control+Enter");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}a & b\\ \placeholder{} & \placeholder{}\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test('ctrl+Enter on the "otherwise" row adds a piece above it', async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "c",
    );
    await mf.press("Control+Enter");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}a & b\\ \placeholder{} & \placeholder{}\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("Enter adds a piece below, caret in its value", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "b",
    );
    await mf.press("Enter");
    await mf.pressSequentially("1");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}a & b\\ 1 & \placeholder{}\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("Enter in an empty piece adds another", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`,
      "b",
    );
    await mf.press("Enter");
    await mf.press("Enter");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}a & b\\ \placeholder{} & \placeholder{}\\ \placeholder{} & \placeholder{}\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("ctrl+Enter outside a cases does nothing", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("x+1");
    await mf.press("Control+Enter");
    await expect.poll(() => mf.evaluate(getLatex)).toBe("x+1");
  });
});

test.describe("The piece toolbar", () => {
  const TWO_ROWS = String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`;
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });

  test("shows only while the caret is in a cases", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("cases");
    await expect(page.getByRole("dialog", { name: "Pieces" })).toBeVisible();
    await mf.evaluate((e) =>
      (e as MathfieldElement).executeCommand("moveToMathfieldEnd"),
    );
    await expect(button(page, "Add piece below")).toBeHidden();
  });

  test("stays open on Tab between cells", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "a");
    const popup = page.getByRole("dialog", { name: "Pieces" });
    await expect(popup).toBeVisible();
    // Base UI marks a closing popup with data-closed. A closed popup can
    // remount as a new element, so the mark goes on the body.
    await popup.evaluate((e) => {
      new MutationObserver(() => {
        if (e.hasAttribute("data-closed"))
          document.body.dataset.toolbarClosed = "";
      }).observe(e, { attributeFilter: ["data-closed"] });
    });
    await mf.press("Tab");
    await mf.press("Tab");
    await expect(popup).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-toolbar-closed",
    );
  });

  test("adds a piece above the caret's", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "a");
    await button(page, "Add piece above").click();
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}\placeholder{} & \placeholder{}\\ a & b\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("can't add below otherwise or remove the last piece", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "c");
    await expect(button(page, "Add piece below")).toBeDisabled();
    await expect(button(page, "Add piece above")).toBeEnabled();
    // Any spelling `isOtherwiseCondition` takes.
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \text{Otherwise}.\end{cases}`,
      "c",
    );
    await expect(button(page, "Add piece below")).toBeDisabled();
    // An empty last condition is "otherwise" too.
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ c & \end{cases}`,
      "c",
    );
    await expect(button(page, "Add piece below")).toBeDisabled();
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}x & x>0\end{cases}`,
      "x",
    );
    await expect(button(page, "Remove piece")).toBeDisabled();
  });

  test("acts on the innermost cases", async ({ page, prepareScene }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}\begin{cases}1 & y>0\end{cases} & x>0\end{cases}`,
      "1",
    );
    await button(page, "Add piece below").click();
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}\begin{cases}1 & y>0\\ \placeholder{} & \placeholder{}\end{cases} & x>0\end{cases}`,
      );
  });

  test("hides when focus moves to another field", async ({
    page,
    prepareScene,
  }) => {
    const scene = new SceneBuilder();
    scene.folder().variable({
      description: "Piecewise",
      value: {
        type: "assignment",
        lhs: String.raw`f\left(x\right)`,
        rhs: TWO_ROWS,
      },
    });
    const key = await prepareScene(scene.json());
    await page.goto(`/${key}`);
    const item = await new AppPage(page).getUniqueItemSettings({
      description: "Piecewise",
    });
    const rhs = item.field("Value (right-hand side)");
    await rhs.click();
    await setLatexWithCaret(rhs, TWO_ROWS, "a");
    await expect(button(page, "Add piece below")).toBeVisible();
    await item.field("Value (left-hand side)").click();
    await expect(button(page, "Add piece below")).toBeHidden();
  });

  test("right-click offers the piece commands only inside a cases", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await mf.pressSequentially("x+1");
    await mf.click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveCount(0);
    await setLatexWithCaret(mf, TWO_ROWS, "a");
    await rightClickAtom(page, mf, "b");
    await expect(
      page.getByRole("menuitem", { name: "Add piece below" }),
    ).toBeVisible();
  });

  test("right-click acts on the piece under the pointer", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(
      mf,
      String.raw`\begin{cases}a & b\\ d & e\\ c & \text{otherwise}\end{cases}`,
      "a",
    );
    await rightClickAtom(page, mf, "d");
    await page.getByRole("menuitem", { name: "Remove piece" }).click();
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(String.raw`\begin{cases}a & b\\ c & \text{otherwise}\end{cases}`);
  });

  // The menu opens below the pointer, so from the first row its first item
  // lies over the field.
  test("right-click runs a command whose menu item covers the field", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "c");
    await rightClickAtom(page, mf, "a");
    const item = page.getByRole("menuitem", { name: "Add piece above" });
    const [field, target] = [await mf.boundingBox(), await item.boundingBox()];
    if (!field || !target) throw new Error("No field or no menu item");
    // The click lands on the item's center.
    const x = target.x + target.width / 2;
    const y = target.y + target.height / 2;
    expect(x).toBeGreaterThan(field.x);
    expect(x).toBeLessThan(field.x + field.width);
    expect(y).toBeGreaterThan(field.y);
    expect(y).toBeLessThan(field.y + field.height);
    await item.click();
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}\placeholder{} & \placeholder{}\\ a & b\\ c & \text{otherwise}\end{cases}`,
      );
  });

  test("Enter in the right-click menu runs the highlighted command", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "c");
    await rightClickAtom(page, mf, "a");
    const item = page.getByRole("menuitem", { name: "Add piece above" });
    await expect(item).toBeVisible();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => mf.evaluate(getLatex))
      .toBe(
        String.raw`\begin{cases}\placeholder{} & \placeholder{}\\ a & b\\ c & \text{otherwise}\end{cases}`,
      );
    await expect(item).toBeHidden();
  });

  test("a click on the field closes the right-click menu", async ({
    page,
    prepareScene,
  }) => {
    const mf = await focusEmptyCoords(page, prepareScene);
    await setLatexWithCaret(mf, TWO_ROWS, "a");
    await rightClickAtom(page, mf, "a");
    const item = page.getByRole("menuitem", { name: "Add piece below" });
    await expect(item).toBeVisible();
    // Right of the menu.
    const box = await mf.boundingBox();
    if (!box) throw new Error("No field");
    await mf.click({ position: { x: box.width - 15, y: box.height / 2 } });
    await expect(item).toBeHidden();
    // The click was not on a menu item.
    expect(await mf.evaluate(getLatex)).toBe(TWO_ROWS);
  });
});

// Stock MathLive leaves a "(" typed after a decimal number plain, for its
// repeating decimal notation; `repeatingDecimalParentheses` is off here.
test.describe("A parenthesis typed after a decimal number", () => {
  const cases = [
    [
      "is a fence around a fraction",
      "0.5(1/2)+1",
      String.raw`0.5\left(\frac12\right)+1`,
    ],
    [
      "is a fence that a closer typed in a subscript closes",
      "[0.5(x_1),2]",
      String.raw`\left\lbrack0.5\left(x_1\right),2\right\rbrack`,
    ],
    // With the option on this is MathLive's repeating decimal, "1.23(456)".
    [
      "is a fence around digits alone",
      "1.23(456)+1",
      String.raw`1.23\left(456\right)+1`,
    ],
  ];
  cases.forEach(([name, typed, expected]) => {
    test(name, async ({ page, prepareScene }) => {
      const mf = await focusEmptyCoords(page, prepareScene);
      await mf.pressSequentially(typed);
      await expect.poll(() => mf.evaluate(getLatex)).toBe(expected);
    });
  });
});
