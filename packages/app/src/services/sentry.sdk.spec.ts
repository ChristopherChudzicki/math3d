import { test, expect, vi } from "vitest";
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
  const before = String.raw`\beta+`.repeat(1000);
  const after = String.raw`+\beta`.repeat(1000);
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
    text: `é${"k".repeat(149)}`,
    excerpt: `é${"k".repeat(99)}`,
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
