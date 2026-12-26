import assert from "node:assert/strict";
import test from "node:test";
import type { LanguageModelUsage } from "ai";
import { AnswerTelemetry } from "./telemetry.server";

const usage: LanguageModelUsage = {
  inputTokens: 13,
  outputTokens: 2,
  totalTokens: 15,
  inputTokenDetails: {
    cacheReadTokens: 0,
    cacheWriteTokens: undefined,
    noCacheTokens: 13,
  },
  outputTokenDetails: { textTokens: 2, reasoningTokens: 0 },
  raw: { private: "PRIVATE raw data" },
};

test("events time only the first text, preserve zero counts and whitelist fields", (t) => {
  let now = 100;
  t.mock.method(performance, "now", () => now);
  const sink = t.mock.method(console, "info", () => {});
  const event = new AnswerTelemetry();
  event.verificationDecision = "skipped";
  now = 128;
  event.firstText();
  now = 250;
  event.firstText();
  event.recordUsage(usage, {
    gateway: {
      cost: "0.00001",
      generationId: "gen_01ARZ3NDEKTSV4RRFFQ69G5FAV",
      content: "PRIVATE",
    },
  });
  event.finish("success");
  assert.equal(sink.mock.callCount(), 1);
  const [line] = sink.mock.calls[0].arguments;
  assert.doesNotMatch(line, /PRIVATE/);
  const data = JSON.parse(line);
  assert.match(data.requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(data, {
    event: "ai_request",
    endpoint: "answer",
    requestId: data.requestId,
    model: "deepseek/deepseek-v4.1-flash",
    region: process.env.VERCEL_REGION ?? null,
    gatewayGenerationId: "gen_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    verificationDecision: "skipped",
    rateLimitDecision: "passed",
    outcome: "success",
    ttftMs: 28,
    durationMs: 150,
    inputTokens: 13,
    outputTokens: 2,
    cacheReadTokens: 0,
    costUsd: 0.00001,
  });
});

test("invalid Gateway generation IDs in metadata and errors are discarded", (t) => {
  const sink = t.mock.method(console, "info", () => {});
  for (const generationId of [
    "PRIVATE_MARKER",
    "gen_81ARZ3NDEKTSV4RRFFQ69G5FAV", // Exceeds 128 bits.
    "gen_01ARZ3NDEKTSV4RRFFQ69G5FAI", // Outside Crockford Base32.
    "gen_01ARZ3NDEKTSV4RRFFQ69G5FA",
  ]) {
    const event = new AnswerTelemetry();
    event.recordUsage(usage, { gateway: { generationId } });
    event.finish("success");
    new AnswerTelemetry().finish("model_error", "passed", generationId);
  }
  assert.equal(sink.mock.callCount(), 8);
  for (const {
    arguments: [line],
  } of sink.mock.calls)
    assert.equal(JSON.parse(line).gatewayGenerationId, null);
});

test("untrusted metadata cannot add log fields or interrupt generation", (t) => {
  const sink = t.mock.method(console, "info", () => {});
  const event = new AnswerTelemetry();
  event.recordUsage(usage, {
    gateway: { generationId: { text: "PRIVATE" }, cost: "PRIVATE" },
  });
  event.finish("model_error");
  const [line] = sink.mock.calls[0].arguments;
  assert.doesNotMatch(line, /PRIVATE/);
  assert.equal(JSON.parse(line).gatewayGenerationId, null);
  assert.equal(JSON.parse(line).costUsd, null);
  const broken = new AnswerTelemetry();
  assert.doesNotThrow(() => {
    broken.recordUsage(usage, {
      get gateway(): never {
        throw new Error("unreadable metadata");
      },
    });
    broken.finish("success");
  });
});
