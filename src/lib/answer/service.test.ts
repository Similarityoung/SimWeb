import assert from "node:assert/strict";
import test from "node:test";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { fakeGateway } from "../../../tests/answer-upstream";
import { createAnswerStream } from "./service.server";
import { answerErrors, type Answer, type AnswerRequest } from "./schema";
import { AnswerTelemetry } from "./telemetry.server";

const request: AnswerRequest = {
  question: { type: "topic", topic: "about" },
  lastShownReferences: [],
};
const answer: Answer = {
  kind: "answer",
  text: '你好，"quoted"\n第二行。',
  references: [{ type: "project", id: "simweb" }],
};

test("Gateway restricts routing to DeepSeek and parses fragmented UTF-8 JSON into progressive SDK UI data", async () => {
  let calls = 0;
  const model = fakeGateway(JSON.stringify(answer), {
    inspect(body) {
      calls++;
      assert.deepEqual(body.providerOptions, {
        gateway: { only: ["deepseek"] },
        deepseek: { thinking: { type: "disabled" } },
      });
      assert.equal(body.maxOutputTokens, 2048);
      assert.equal((body.responseFormat as { type: string }).type, "json");
    },
  });
  const events = [];
  for await (const event of createAnswerStream(
    request,
    new AbortController().signal,
    model,
  ))
    events.push(event);
  assert.equal(calls, 1);
  assert.equal(events[0].type, "start");
  assert.deepEqual(events.at(-1), { type: "finish", finishReason: "stop" });
  const parts = events.filter((e) => e.type === "data-answer");
  assert.ok(parts.length > 2);
  assert.equal(new Set(parts.map((p) => p.id)).size, 1);
  assert.deepEqual(parts.at(-1)?.data, { status: "complete", answer });
});

for (const [label, output, options] of [
  ["truncated valid JSON", JSON.stringify(answer), { finish: "length" }],
  [
    "error then valid JSON and stop",
    JSON.stringify(answer),
    { error: { message: "PRIVATE provider detail" } },
  ],
  [
    "bad reference",
    JSON.stringify({
      ...answer,
      references: [{ type: "article", id: "invented" }],
    }),
    {},
  ],
  ["invalid JSON", '{"text":"unfinished', {}],
  [
    "missing answer text",
    JSON.stringify({ kind: "answer", references: [] }),
    {},
  ],
  [
    "duplicate references",
    JSON.stringify({
      ...answer,
      references: [...answer.references, ...answer.references],
    }),
    {},
  ],
  [
    "unmatched with references",
    JSON.stringify({ ...answer, kind: "unmatched" }),
    {},
  ],
  ["rate limited", "", { status: 429 }],
  ["budget exceeded", "", { status: 402 }],
  ["provider unavailable", "", { status: 503 }],
] as const)
  test(`failed streams never declare completion: ${label}`, async () => {
    let calls = 0;
    const model = fakeGateway(output, {
      ...options,
      inspect: () => {
        calls++;
      },
    });
    const events = [];
    for await (const event of createAnswerStream(
      request,
      new AbortController().signal,
      model,
    ))
      events.push(event);
    assert.ok(
      !events.some(
        (e) =>
          e.type === "finish" ||
          (e.type === "data-answer" && e.data.status === "complete"),
      ),
    );
    assert.equal(calls, 1);
    const error = events.find((e) => e.type === "error");
    assert.ok(error);
    assert.ok(!error.errorText.includes("PRIVATE"));
    if ("status" in options)
      assert.equal(
        error.errorText,
        {
          402: answerErrors.budget,
          429: answerErrors.limited,
          503: answerErrors.unavailable,
        }[options.status],
      );
  });

for (const [statusCode, message, outcome, rate] of [
  [402, answerErrors.budget, "budget_exceeded", "gateway_402"],
  [429, answerErrors.limited, "rate_limited", "upstream_429"],
  [503, answerErrors.unavailable, "unavailable", "passed"],
] as const)
  test(`stream error ${statusCode} is mapped from a plain SSE payload`, async (t) => {
    const sink = t.mock.method(console, "info", () => {});
    let calls = 0;
    const model = fakeGateway(JSON.stringify(answer), {
      error: { statusCode, message: "PRIVATE provider detail" },
      inspect() {
        calls++;
      },
    });
    const events = await Array.fromAsync(
      createAnswerStream(
        request,
        new AbortController().signal,
        model,
        new AnswerTelemetry(),
      ),
    );
    assert.equal(calls, 1);
    assert.ok(
      !events.some(
        (event) =>
          event.type === "finish" ||
          (event.type === "data-answer" && event.data.status === "complete"),
      ),
    );
    assert.deepEqual(
      events.filter((event) => event.type === "error"),
      [{ type: "error", errorText: message }],
    );
    assert.doesNotMatch(JSON.stringify(events), /PRIVATE/);
    assert.equal(sink.mock.callCount(), 1);
    const [line] = sink.mock.calls[0].arguments;
    assert.doesNotMatch(line, /PRIVATE/);
    const event = JSON.parse(line);
    assert.equal(event.outcome, outcome);
    assert.equal(event.rateLimitDecision, rate);
  });

test("a status-only SSE error keeps its Gateway classification", async () => {
  const model = fakeGateway("", { error: { statusCode: 402 } });
  const events = await Array.fromAsync(
    createAnswerStream(request, new AbortController().signal, model),
  );
  assert.deepEqual(events.at(-1), {
    type: "error",
    errorText: answerErrors.budget,
  });
});

test("Gateway warning payloads and invalid generation IDs never reach logs", async (t) => {
  const warnings = t.mock.method(process, "emitWarning", () => {});
  const consoleWarnings = t.mock.method(console, "warn", () => {});
  const sink = t.mock.method(console, "info", () => {});
  const telemetry = new AnswerTelemetry();
  const events = await Array.fromAsync(
    createAnswerStream(
      request,
      new AbortController().signal,
      fakeGateway(JSON.stringify(answer), {
        warning: true,
        generationId: "PRIVATE_MARKER",
      }),
      telemetry,
    ),
  );
  assert.deepEqual(events.at(-1), { type: "finish", finishReason: "stop" });
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE_MARKER/);
  assert.equal(warnings.mock.callCount(), 0);
  assert.equal(consoleWarnings.mock.callCount(), 0);
  assert.equal(sink.mock.callCount(), 1);
  assert.doesNotMatch(sink.mock.calls[0].arguments[0], /PRIVATE_MARKER/);
  assert.equal(
    JSON.parse(sink.mock.calls[0].arguments[0]).gatewayGenerationId,
    null,
  );
});

for (const [statusCode, message] of [
  [402, answerErrors.budget],
  [429, answerErrors.limited],
  [503, answerErrors.unavailable],
] as const)
  test(`API call error ${statusCode} is redacted without retrying`, async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new APICallError({
          statusCode,
          message: "PRIVATE",
          url: "https://example.com",
          requestBodyValues: { prompt: "PRIVATE prompt" },
          responseBody: "PRIVATE response",
        });
      },
    });
    const events = await Array.fromAsync(
      createAnswerStream(request, new AbortController().signal, model),
    );
    assert.equal(model.doStreamCalls.length, 1);
    assert.deepEqual(events.at(-1), { type: "error", errorText: message });
    assert.equal(log.mock.callCount(), 0);
  });
