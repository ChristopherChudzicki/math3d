/**
 * Model review of pass-3 pairs through the Message Batches API: one request
 * per pair, judged against the intended differences in `TAGS`. See
 * docs/reports/legacy-audit/2026-11-12-pass3-ai-review-spec.md.
 */
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type Anthropic from "@anthropic-ai/sdk";
import type { Pair } from "./route.ts";
import type { Store } from "./store.ts";
import { TAGS, type Item, type Tag } from "./tags.ts";

export const MODEL = "claude-opus-5-5";
export const AI_BATCHES = "ai_batches.jsonl";
export const AI_REVIEWS = "ai_reviews.jsonl";

/** Batch prices for the model, in dollars per million tokens. */
const PRICE = { input: 2, output: 10 };
const ITEMS_CHARS = 8000;

export const AI_VERDICTS = [
  "regression",
  "intended",
  "fine",
  "react_wrong",
  "unsure",
] as const;

export type AiOutput = {
  verdict: (typeof AI_VERDICTS)[number];
  intended: Tag[];
  differences: string[];
  /** Where math3d-next looks worse, intended or not; absent from older reviews. */
  worse?: string[];
};

export type AiReview = {
  custom_id: string;
  id: string;
  key: string;
  batch_id: string;
  output: AiOutput;
  usage: Anthropic.Usage;
  prompt: string;
  at: string;
};

/** A submitted batch, or (with `collected`) one whose results are stored. */
export type AiBatch = {
  batch_id: string;
  custom_ids: string[];
  collected?: boolean;
  at: string;
};

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** Pair ids repeat across scenes with identical screenshots; keys don't. */
export const customId = (key: string, pairId: string) =>
  sha256(`${key}|${pairId}`).slice(0, 32);

export const SYSTEM = `You compare two renders of one saved 3D math scene. Image 1 is from math3d-react, the old app. Image 2 is from math3d-next, which replaces it. Both opened the same scene with the same camera and canvas size.

Decide whether math3d-next is at least as good as math3d-react for a person reading the math. The goal is parity or better, not identical pixels.

Ignore anti-aliasing, a pixel or two of line width or position, font rasterisation, and small changes in lighting or shading tone.

Intended differences, where math3d-next differs on purpose. The user message says which may apply to this scene:
${Object.entries(TAGS)
  .map(([tag, text]) => `- ${tag}: ${text}`)
  .join("\n")}

The user message also gives the scene's items as JSON. An item with "visible": false should not be drawn. Use the items to decide which app is right when they disagree.

Verdicts:
- fine: no difference beyond the ignored ones, or math3d-next is as good or better wherever they differ.
- intended: every notable difference is explained by intended differences, listed in "intended".
- regression: math3d-next is worse: a graphic missing, extra or misshapen, a wrong colour or colour mapping, a wrong camera or view, a missing label.
- react_wrong: math3d-react draws something wrong and math3d-next draws it right.
- unsure: the images can't settle it.

"differences": one sentence per notable difference that "intended" doesn't explain, saying what each app shows. Empty when there is none.

"worse": one sentence per place where math3d-next is worse than math3d-react for a person reading the math, including where an intended difference explains it: an intended difference can still be a step back. Empty when math3d-next is as good or better everywhere.`;

export const PROMPT_HASH = sha256(SYSTEM).slice(0, 12);

const SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: [...AI_VERDICTS] },
    intended: {
      type: "array",
      items: { type: "string", enum: Object.keys(TAGS) },
    },
    differences: { type: "array", items: { type: "string" } },
    worse: { type: "array", items: { type: "string" } },
  },
  required: ["verdict", "intended", "differences", "worse"],
  additionalProperties: false,
};

/** Items as JSON lines, whole items only, with empty properties dropped. */
export const itemsText = (items: Item[], limit = ITEMS_CHARS) => {
  const lines: string[] = [];
  let length = 0;
  for (const item of items) {
    const properties = Object.fromEntries(
      Object.entries(item.properties).filter(([, v]) => v !== ""),
    );
    const line = JSON.stringify({ ...item, properties });
    if (length + line.length > limit) {
      lines.push(`${items.length - lines.length} more items omitted`);
      break;
    }
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join("\n");
};

const image = (store: Store, sha: string) => ({
  type: "image" as const,
  source: {
    type: "base64" as const,
    media_type: "image/png" as const,
    data: store.readImage(sha).toString("base64"),
  },
});

export const requestFor = (
  store: Store,
  pair: Pair,
  items: Item[] | undefined,
): Anthropic.Messages.BatchCreateParams.Request => {
  const { react, next } = pair;
  if (react?.status !== "ok" || next?.status !== "ok") {
    throw new Error(`${pair.entry.key} has no pair of images to review`);
  }
  if (!items) throw new Error(`--legacy has no scene ${pair.entry.key}`);
  return {
    custom_id: customId(pair.entry.key, pair.id),
    params: {
      model: MODEL,
      max_tokens: 16000,
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: SCHEMA },
      },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Image 1: math3d-react" },
            image(store, react.image),
            { type: "text", text: "Image 2: math3d-next" },
            image(store, next.image),
            {
              type: "text",
              text: `Intended differences that may apply: ${pair.tags.join(", ") || "none"}\n\nItems:\n${itemsText(items)}`,
            },
          ],
        },
      ],
    },
  };
};

/** The review a batch result holds, or why it holds none. */
export const outputOf = (
  result: Anthropic.Messages.MessageBatchResult,
): AiOutput | string => {
  if (result.type !== "succeeded") return result.type;
  const { message } = result;
  if (message.stop_reason !== "end_turn") return message.stop_reason ?? "?";
  const text = message.content.find((b) => b.type === "text");
  if (!text) return "no text";
  try {
    return JSON.parse(text.text) as AiOutput;
  } catch {
    return "unparsable";
  }
};

export const costOf = (usage: Anthropic.Usage) =>
  (((usage.input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0)) *
    PRICE.input +
    (usage.output_tokens ?? 0) * PRICE.output) /
  1e6;

/**
 * Stores the results of every ended, uncollected batch (matched against
 * `all`), then submits the pairs of `submit` that are neither reviewed under
 * this prompt nor in a pending batch (all of them when `force`), waits for
 * that batch and stores it.
 */
export const review = async (
  client: Anthropic,
  store: Store,
  all: Pair[],
  submit: { pair: Pair; items: Item[] | undefined }[],
  { force = false, log = console.log } = {},
) => {
  const byCustomId = new Map(all.map((p) => [customId(p.entry.key, p.id), p]));
  const collect = async (batchId: string) => {
    let cost = 0;
    const failed: Record<string, number> = {};
    for await (const r of await client.messages.batches.results(batchId)) {
      const output = outputOf(r.result);
      const pair = byCustomId.get(r.custom_id);
      if (r.result.type === "succeeded") cost += costOf(r.result.message.usage);
      if (typeof output === "string" || !pair) {
        const reason = typeof output === "string" ? output : "unknown pair";
        failed[reason] = (failed[reason] ?? 0) + 1;
        continue;
      }
      store.append(AI_REVIEWS, {
        custom_id: r.custom_id,
        id: pair.id,
        key: pair.entry.key,
        batch_id: batchId,
        output,
        usage: (r.result as Anthropic.Messages.MessageBatchSucceededResult)
          .message.usage,
        prompt: PROMPT_HASH,
        at: new Date().toISOString(),
      } satisfies AiReview);
    }
    log(`batch ${batchId}: $${cost.toFixed(2)}`, failed);
  };

  const batches = store.latest<AiBatch>(AI_BATCHES, (b) => b.batch_id);
  const pending = new Set<string>();
  for (const batch of batches.values()) {
    if (batch.collected) continue;
    const status = await client.messages.batches.retrieve(batch.batch_id);
    if (status.processing_status === "ended") {
      await collect(batch.batch_id);
      store.append(AI_BATCHES, { ...batch, collected: true });
    } else {
      batch.custom_ids.forEach((id) => pending.add(id));
    }
  }

  const reviewed = store.latest<AiReview>(AI_REVIEWS, (r) => r.custom_id);
  const todo = submit
    .map((p) => ({ ...p, id: customId(p.pair.entry.key, p.pair.id) }))
    .filter(
      ({ id }) =>
        !pending.has(id) && (force || reviewed.get(id)?.prompt !== PROMPT_HASH),
    );
  if (!todo.length) {
    log(`nothing to submit (${pending.size} pending)`);
    return;
  }
  // PROMPT_HASH covers every tag's text, so editing one resubmits every pair.
  const costs = [...reviewed.values()].map((r) => costOf(r.usage));
  const mean = costs.reduce((a, b) => a + b, 0) / costs.length;
  log(
    costs.length
      ? `submitting ${todo.length} pairs, ~$${(todo.length * mean).toFixed(2)} at the mean of ${costs.length} earlier reviews`
      : `submitting ${todo.length} pairs; no earlier review to estimate the cost from`,
  );
  const batch = await client.messages.batches.create({
    requests: todo.map((p) => requestFor(store, p.pair, p.items)),
  });
  const record: AiBatch = {
    batch_id: batch.id,
    custom_ids: todo.map((p) => p.id),
    at: new Date().toISOString(),
  };
  store.append(AI_BATCHES, record);
  log(`submitted ${todo.length} as ${batch.id}`);
  for (;;) {
    await sleep(60_000);
    const status = await client.messages.batches.retrieve(batch.id);
    if (status.processing_status === "ended") break;
    log(status.processing_status, status.request_counts);
  }
  await collect(batch.id);
  store.append(AI_BATCHES, { ...record, collected: true });
};
