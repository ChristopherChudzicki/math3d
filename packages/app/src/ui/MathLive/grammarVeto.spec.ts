import { assert, beforeEach, expect, test, vi } from "vitest";
import type { MathfieldElement, Selector } from "@math3d/math-live";
import mountRealMathfield from "@/test_util/realMathfield";
import { keepInGrammar } from "./grammarVeto";
import type { GrammarBreach, GrammarVeto, Refusal } from "./grammarVeto";
import { inlineShortcuts } from "./options";

/*
 * What needs no browser. MathLive's keyboard, the browser's own clipboard events
 * and the app's other key handlers are in the E2E suite
 * (mathfield-grammar.test.ts).
 */

let field: MathfieldElement;
let sink: Element;
let veto: GrammarVeto;
let refusals: Refusal[];
let breaches: GrammarBreach[];
/** The field's value at each edit reported to the app. */
let reported: string[];

const mount = (loaded = "") => {
  document.body.replaceChildren();
  field = mountRealMathfield();
  Object.assign(field, { inlineShortcuts, value: loaded });
  const found = field.shadowRoot?.querySelector("[part=keyboard-sink]");
  assert(found);
  sink = found;
  refusals = [];
  breaches = [];
  reported = [];
  veto = keepInGrammar(
    field,
    (refusal) => refusals.push(refusal),
    (breach) => breaches.push(breach),
  );
  field.addEventListener("input", () => {
    if (!veto.checkEdit()) reported.push(field.getValue());
  });
};

beforeEach(() => mount());

/** Lets MathLive report the last edit, from its timer. */
const reports = () =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

/** Whether the key is left to type its character. */
const keydown = (key: string) =>
  sink.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );

/** Inserts `text`, and runs microtasks, as a browser does after its event. */
const insertUnreported = async (text: string) => {
  sink.textContent = text;
  sink.dispatchEvent(new InputEvent("input", { data: text }));
  await Promise.resolve();
};

/** Inserts `text` at once, with no keydown, as an input method does. */
const insert = async (text: string) => {
  await insertUnreported(text);
  await reports();
};

const type = (keys: string) =>
  Array.from(keys).reduce(async (before, key) => {
    await before;
    if (keydown(key)) await insert(key);
    else await reports();
  }, Promise.resolve());

/** Runs a command after a keydown, as MathLive does for a key bound to it. */
const run = async (command: Selector) => {
  keydown("Control");
  field.executeCommand(command);
  await reports();
};

// jsdom has no ClipboardEvent, and MathLive sends one of its own at a paste.
vi.stubGlobal("ClipboardEvent", Event);

const paste = async (text: string) => {
  const getData = (format: string) => (format === "text/plain" ? text : "");
  sink.dispatchEvent(
    Object.assign(new Event("paste"), { clipboardData: { getData } }),
  );
  await reports();
};

const select = (from: number, to: number) =>
  Object.assign(field, { selection: { ranges: [[from, to]] } });

// MathLive makes an undo step of each run of like characters.
test("undo and redo step past each part of a refused insert, to the edit beside it", async () => {
  await type("a+");
  await insert("é+");
  expect(field.getValue()).toBe("a+");
  await run("undo");
  expect(field.getValue()).toBe("a");
  await run("redo");
  expect(field.getValue()).toBe("a+");
  // The insert, and neither the undo nor the redo.
  expect(breaches).toHaveLength(1);
  expect(reported.filter((value) => value.includes("é"))).toEqual([]);
});

// Kept, the "b" would be a part of the text, and "sin(x)" would leave "sin(x".
test("a refused character takes with it all that was inserted with it", async () => {
  await type("a");
  await insert("béc");
  expect(field.getValue()).toBe("a");
  // No telling which character was refused.
  expect(refusals).toEqual([{ character: null }]);
});

// The key's edit is not reported yet when the "é" comes.
test("a refused insert straight after a key leaves the key's letter", async () => {
  await type("a");
  keydown("b");
  await insertUnreported("b");
  await insert("é");
  expect(field.getValue()).toBe("ab");
});

test("an edit not reported when the field loses focus is undone, with no notice", async () => {
  await type("a");
  await insertUnreported("é");
  field.dispatchEvent(new FocusEvent("blur"));
  expect(field.getValue()).toBe("a");
  await reports();
  expect(refusals).toEqual([]);
  expect(breaches).toEqual([
    {
      edit: "insert",
      character: "é",
      text: "aé",
      reason: "non-ascii",
      offset: 1,
    },
  ]);
});

// "_" changes the value and keeps MathLive's redo steps.
test("redo onto a refused value changes nothing, even after a _", async () => {
  await type("x+");
  await insert("é");
  await run("moveToSubscript");
  const before = field.getValue();
  await run("redo");
  expect(field.getValue()).toBe(before);
});

test("a refused key held down leaves no steps for undo to cross", async () => {
  await type("x+");
  await Array.from("é".repeat(60)).reduce(
    (before, key) => before.then(() => insert(key)),
    Promise.resolve(),
  );
  await run("undo");
  expect(field.getValue()).toBe("x");
});

test("undo reaches an edit made while the field was outside the grammar", async () => {
  mount("2é");
  await type("y");
  await run("selectAll");
  await type("z");
  expect(field.getValue()).toBe("z");
  await run("undo");
  expect(field.getValue()).toBe("2éy");
});

// The edit has no keydown, whose check would record the value first.
test.each([
  { origin: "loaded with the field", open: () => mount("2é") },
  {
    origin: "set by the app",
    open: () => {
      field.setValue("2é");
      veto.accept();
    },
  },
])(
  "undo comes back to a value outside the grammar $origin",
  async ({ open }) => {
    open();
    field.executeCommand("selectAll");
    await insert("z");
    await run("undo");
    expect(field.getValue()).toBe("2é");
  },
);

test("a refused cut is undone, and not widened as a deletion is", async () => {
  mount("x_1+y_2");
  // "+y", which leaves "x_1_2".
  select(4, 6);
  const cut = new Event("cut", { bubbles: true, composed: true });
  sink.dispatchEvent(
    Object.assign(cut, { clipboardData: { setData: () => {} } }),
  );
  await reports();
  expect(field.getValue()).toBe("x_1+y_2");
  expect(refusals).toEqual([{ character: null }]);
  expect(breaches).toMatchObject([{ edit: "cut", text: "x_1_2" }]);
});

test("a refused deletion is a breach, and one accepted once widened is not", async () => {
  mount("x^2y^3");
  select(4, 5);
  await run("deleteBackward");
  expect(field.getValue()).toBe("x^2");
  expect(breaches).toEqual([]);

  mount("\\sqrt{x^2}^3");
  select(0, 0);
  await run("deleteForward");
  expect(field.getValue()).toBe("\\sqrt{x^2}^3");
  expect(breaches).toEqual([
    {
      edit: "delete",
      character: null,
      text: "x^2^3",
      reason: "grammar",
      offset: 3,
    },
  ]);
});

// `checkGrammar` accepts the prime, so it gives no reason for the refusal.
test("a refused prime is a breach with its own reason", async () => {
  await type("u'");
  expect(field.getValue()).toBe("u");
  expect(breaches).toEqual([
    {
      edit: "insert",
      character: "'",
      text: "u^{\\prime}",
      reason: "prime",
      offset: 3,
    },
  ]);
});

test("a paste is a breach when it takes the field out of the grammar", async () => {
  await type("k+");
  await paste("m");
  expect(breaches).toEqual([]);
  await paste("é");
  // An edit of a field already outside is no breach.
  await type("n");
  await paste("t");
  expect(field.getValue()).toBe("k+mént");
  expect(breaches).toEqual([
    {
      edit: "paste",
      character: null,
      text: "k+mé",
      reason: "non-ascii",
      offset: 3,
    },
  ]);
});

// MathLive announces it all the same, and the next key checks the field.
test("a paste that inserts nothing is no breach in a field already outside", async () => {
  mount("2é");
  await paste("");
  await type("y");
  expect(field.getValue()).toBe("2éy");
  expect(breaches).toEqual([]);
});

// The field's value stays "f'", which the grammar refuses for the "'" itself.
test("a prime pasted into an empty field is reported in MathLive's spelling", async () => {
  await paste("f'");
  expect(field.getValue()).toBe("f'");
  expect(breaches).toMatchObject([
    { edit: "paste", text: "f^{\\prime}", reason: "prime" },
  ]);
});

// MathLive deletes the selection as composing starts, here leaving "x^2^3".
test.each([
  { composed: "a", expected: "x^2a^3" },
  { composed: "é", expected: "x^2y^3" },
])(
  "$composed composed over a selection is checked once, when done",
  async ({ composed, expected }) => {
    mount("x^2y^3");
    select(4, 5);
    const compose = async (event: string) => {
      const init = { data: composed, bubbles: true, composed: true };
      sink.dispatchEvent(new CompositionEvent(event, init));
      await reports();
    };
    await compose("compositionstart");
    // MathLive draws in the next frame, and throws if the field is gone by then.
    await new Promise(requestAnimationFrame);
    await compose("compositionupdate");
    await compose("compositionend");
    expect(field.getValue()).toBe(expected);
  },
);
