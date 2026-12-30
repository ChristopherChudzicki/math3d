import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { customId, itemsText, outputOf } from "./ai.ts";

describe("customId", () => {
  it("differs for two scenes with the same pair id", () => {
    expect(customId("a", "t|x|y")).not.toBe(customId("b", "t|x|y"));
    expect(customId("a", "t|x|y")).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("itemsText", () => {
  const item = (id: string) => ({
    id,
    type: "POINT",
    properties: { coords: "[1,2,3]" },
  });

  it("drops empty properties and cuts at whole items", () => {
    const one = JSON.stringify({
      id: "1",
      type: "POINT",
      properties: { coords: "[1,2,3]" },
    });
    expect(itemsText([item("1"), item("2"), item("3")], one.length + 1)).toBe(
      `${one}\n2 more items omitted`,
    );
  });
});

describe("outputOf", () => {
  const succeeded = (
    stop_reason: string,
    text: string,
  ): Anthropic.Messages.MessageBatchResult =>
    ({
      type: "succeeded",
      message: { stop_reason, content: [{ type: "text", text }] },
    }) as unknown as Anthropic.Messages.MessageBatchResult;

  it("parses a finished answer", () => {
    const output = { verdict: "fine", intended: [], differences: [] };
    expect(outputOf(succeeded("end_turn", JSON.stringify(output)))).toEqual(
      output,
    );
  });

  it("gives no review for a cut-off answer or a failed request", () => {
    expect(outputOf(succeeded("max_tokens", "{"))).toBe("max_tokens");
    expect(
      outputOf({ type: "expired" } as Anthropic.Messages.MessageBatchResult),
    ).toBe("expired");
  });
});
