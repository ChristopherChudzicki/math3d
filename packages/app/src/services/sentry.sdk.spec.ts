import { assert, test, expect, vi } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import * as Sentry from "@sentry/react";

type Transport = ReturnType<NonNullable<Sentry.BrowserOptions["transport"]>>;
type Envelope = Parameters<Transport["send"]>[0];
const envelopes: Envelope[] = [];

// The real SDK, with a transport that records envelopes instead of sending them.
vi.mock("@sentry/react", async (importOriginal) => {
  const actual = await importOriginal<typeof Sentry>();
  return {
    ...actual,
    init: (options: Sentry.BrowserOptions) =>
      actual.init({
        ...options,
        transport: (): Transport => ({
          send: async (envelope) => {
            envelopes.push(envelope);
            return {};
          },
          flush: async () => true,
        }),
      }),
  };
});

vi.stubEnv("VITE_SENTRY_DSN", "https://abc123@o1.ingest.sentry.io/42");
const { countGrammarBreach } = await import("./sentry");

const sentEvents = () =>
  envelopes.flatMap(([, items]) =>
    items.flatMap(([header, payload]) =>
      header.type === "event" ? [payload as Sentry.Event] : [],
    ),
  );

test("asks Sentry not to infer the user's IP address", () => {
  expect(Sentry.getClient()?.getSdkMetadata()?.sdk?.settings?.infer_ip).toBe(
    "never",
  );
});

test("an info-level message carries no synthetic exception", async () => {
  Sentry.captureMessage("x", { level: "info" });
  await Sentry.flush();
  const [event] = sentEvents();
  expect(event).toMatchObject({ message: "x", level: "info" });
  expect(event.exception).toBeUndefined();
});

/** The metrics sent since the last call, as the SDK serializes them. */
const takeMetrics = async () => {
  await Sentry.flush();
  return envelopes
    .splice(0)
    .flatMap(([, items]) =>
      items.flatMap(([header, payload]) =>
        header.type === "trace_metric"
          ? (payload as { items: unknown[] }).items
          : [],
      ),
    );
};

test("a refused edit is counted with the text on both sides of the failure", async () => {
  const before = "+".repeat(1000);
  const after = "-".repeat(1000);
  countGrammarBreach({
    edit: "insert",
    character: "é",
    text: `${before}é${after}`,
    reason: "non-ascii",
    offset: before.length,
  });
  expect(await takeMetrics()).toEqual([
    expect.objectContaining({
      name: "math_field.edit_refused",
      type: "counter",
      value: 1,
      attributes: expect.objectContaining({
        edit: { value: "insert", type: "string" },
        character: { value: "é", type: "string" },
        reason: { value: "non-ascii", type: "string" },
        offset: { value: before.length, type: "integer" },
        excerpt: {
          value: `${before.slice(-100)}é${after.slice(0, 99)}`,
          type: "string",
        },
      }),
    }),
  ]);
});

test.each([
  {
    name: "starts at the failure if nothing is before it",
    text: `é${"+".repeat(149)}`,
    excerpt: `é${"+".repeat(99)}`,
  },
  {
    name: "holds no half of an emoji cut in two",
    text: `é${"😀".repeat(300)}`,
    excerpt: `é${"😀".repeat(49)}`,
  },
])("the excerpt of a kept paste $name", async ({ text, excerpt }) => {
  countGrammarBreach({
    edit: "paste",
    character: null,
    text,
    reason: "non-ascii",
    offset: 0,
  });
  const [metric] = await takeMetrics();
  expect(metric).toMatchObject({
    name: "math_field.pasted_outside_grammar",
    attributes: { edit: { value: "paste" }, excerpt: { value: excerpt } },
  });
  expect(metric).not.toHaveProperty("attributes.character");
});

test.each([
  {
    name: "letters and digits, but not the grammar's commands",
    text: String.raw`\frac{x_1}{2k}+\sin\left(t\right)+é`,
    excerpt: String.raw`\frac{a_0}{0a}+\sin\left(a\right)+é`,
  },
  {
    name: "a command the grammar lacks, but not the one it stopped at",
    text: String.raw`C:\Users\sam\notes`,
    excerpt: String.raw`a:\Users\aaa\aaaaa`,
  },
  {
    name: "letters outside ASCII, but not the character it stopped at",
    text: "é+Zoë",
    excerpt: "é+aaa",
  },
])("the excerpt masks $name", async ({ text, excerpt }) => {
  const check = checkGrammar(text);
  assert(!check.ok);
  countGrammarBreach({ edit: "paste", character: null, text, ...check });
  const [metric] = await takeMetrics();
  expect(metric).toMatchObject({ attributes: { excerpt: { value: excerpt } } });
});
