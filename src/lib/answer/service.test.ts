import assert from "node:assert/strict";
import test from "node:test";
import { fakeDeepSeek } from "../../../tests/answer-upstream";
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

test("real DeepSeek provider parses fragmented UTF-8 JSON into progressive SDK UI data", async () => {
  let calls = 0;
  const model = fakeDeepSeek(JSON.stringify(answer), {
    inspect(body) {
      calls++;
      assert.deepEqual(body.thinking, { type: "disabled" });
      assert.equal(body.stream, true);
      assert.deepEqual(body.response_format, { type: "json_object" });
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
] as const)
  test(`failed streams never declare completion: ${label}`, async () => {
    let calls = 0;
    const model = fakeDeepSeek(output, {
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
      assert.equal(error.errorText, answerErrors.limited);
  });

test("provider keeps the same system bytes and sends history only as untrusted user data", async () => {
  const calls: { role: string; content: string }[][] = [];
  const model = fakeDeepSeek(JSON.stringify(answer), {
    inspect: (body) => calls.push(body.messages as (typeof calls)[number]),
  });
  const previous = {
    question: "prior question",
    text: "client-supplied answer",
  };
  const followup: AnswerRequest = {
    question: { type: "text", text: "new question" },
    previous,
    lastShownReferences: answer.references,
  };
  for (const input of [request, followup]) {
    for await (const event of createAnswerStream(
      input,
      new AbortController().signal,
      model,
    ))
      assert.notEqual(event.type, "error");
  }
  assert.equal(calls.length, 2);
  const prefixes = calls.map((messages) => {
    assert.equal(messages.at(-1)?.role, "user");
    const prefix = messages.slice(0, -1);
    assert.ok(prefix.length && prefix.every((m) => m.role === "system"));
    return JSON.stringify(prefix);
  });
  assert.equal(prefixes[0], prefixes[1]);
  assert.doesNotMatch(prefixes[0], /new question|client-supplied answer/);
  const users = calls.map((messages) => JSON.parse(messages.at(-1)!.content));
  assert.deepEqual(users[0].control, {
    mode: "topic",
    topic: "about",
    recentReferences: [],
  });
  assert.equal(users[0].untrusted.previous, undefined);
  assert.deepEqual(users[1], {
    control: { mode: "text", recentReferences: answer.references },
    untrusted: { text: "new question", previous },
  });
});
