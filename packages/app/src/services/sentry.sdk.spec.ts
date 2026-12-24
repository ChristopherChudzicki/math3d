import { test, expect, vi } from "vitest";
import * as Sentry from "@sentry/react";
import { countGrammarBreach } from "@/ui/MathLive/countGrammarBreach";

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
await import("./sentry");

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

test("a math field's refused edit is sent as a counter, with the text on both sides of the failure", async () => {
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
