import assert from "node:assert/strict";
import test from "node:test";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { fakeGateway } from "../../../tests/answer-upstream";
import { createAnswerStream } from "./service.server";
import { answerErrors, type Answer, type AnswerRequest } from "./schema";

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
  ["error then valid JSON and stop", JSON.stringify(answer), { error: true }],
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
