import assert from "node:assert/strict";
import test from "node:test";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import {
  createAnswerTransport,
  createConversation,
  exchanges,
  shortRequest,
} from "./conversation";
import {
  answerRequestSchema,
  answerErrors,
  type Answer,
  type AnswerMessage,
  type AnswerRequest,
} from "@/lib/answer/schema";
import type { PublicCatalog } from "./types";

const catalog: PublicCatalog = {
  projects: [
    {
      id: "simweb",
      title: "SimWeb",
      summary: "Site",
      role: "Owner",
      tags: [],
      icon: "globe",
    },
  ],
  articles: [],
};
const answer: Answer = {
  kind: "answer",
  text: '你好，"quoted"\n第二行。',
  references: [{ type: "project", id: "simweb" }],
};
const question = { type: "text" as const, text: "hello" };
const message = {
  role: "user" as const,
  parts: [{ type: "text" as const, text: question.text }],
  metadata: { question },
};
const response = (value: Answer, finish = true) =>
  createUIMessageStreamResponse({
    stream: createUIMessageStream<AnswerMessage>({
      execute: ({ writer }) => {
        writer.write({ type: "start" });
        writer.write({
          type: "data-answer",
          id: "answer",
          data: { status: "streaming", text: "你好" },
        });
        writer.write({
          type: "data-answer",
          id: "answer",
          data: { status: "complete", answer: value },
        });
        if (finish) {
          writer.write({ type: "finish", finishReason: "stop" });
          writer.setOutcome({ status: "completed" });
        }
      },
    }),
  });
function conversation(getToken: () => Promise<string>, fetcher: typeof fetch) {
  return createConversation(catalog, createAnswerTransport(getToken, fetcher));
}

const authorized =
  (fetcher: typeof fetch): typeof fetch =>
  async (url, init) =>
    String(url).endsWith("/api/answer/access")
      ? new Response(null, { status: 204 })
      : fetcher(url, init);

test("Chat consumes SDK UI protocol, retains transcript but sends only the bounded successful history", async () => {
  const requests: AnswerRequest[] = [];
  const chat = conversation(
    async () => "test-token",
    authorized(async (_url, init) => {
      requests.push(answerRequestSchema.parse(JSON.parse(String(init?.body))));
      return response(
        requests.length === 1 ? answer : { ...answer, references: [] },
      );
    }),
  );
  for (const text of ["hello", "more", "again"])
    await chat.sendMessage({
      ...message,
      metadata: { question: { type: "text", text } },
    });
  assert.equal(chat.messages.length, 6);
  assert.ok(exchanges(chat.messages).every((m) => m.complete));
  assert.deepEqual(requests[2].previous, {
    question: "more",
    text: answer.text,
  });
  assert.deepEqual(requests[2].lastShownReferences, answer.references);
  assert.ok(!JSON.stringify(requests[2]).includes('"hello"'));
});

for (const [label, fetcher] of [
  ["complete without finish", async () => response(answer, false)],
  [
    "invalid answer data",
    async () => response({ ...answer, kind: "invented" } as unknown as Answer),
  ],
  [
    "unknown catalog ref",
    async () =>
      response({ ...answer, references: [{ type: "article", id: "missing" }] }),
  ],
  ["HTTP 429", async () => new Response("private", { status: 429 })],
] as const)
  test(`incomplete client messages cannot show cards or enter history: ${label}`, async () => {
    const chat = conversation(async () => "test-token", authorized(fetcher));
    await chat.sendMessage(message);
    const exchange = exchanges(chat.messages)[0];
    assert.equal(exchange.complete, false);
    assert.equal(exchange.answer, undefined);
    assert.ok(exchange.error);
    assert.equal(shortRequest(chat.messages).previous, undefined);
  });

test("clearing into a new Chat isolates late callbacks from a cancelled session", async () => {
  let finish!: () => void;
  const old = conversation(
    async () => "test-token",
    authorized(async () =>
      createUIMessageStreamResponse({
        stream: createUIMessageStream<AnswerMessage>({
          execute: async ({ writer }) => {
            writer.write({ type: "start" });
            writer.write({
              type: "data-answer",
              id: "answer",
              data: { status: "streaming", text: "Old" },
            });
            await new Promise<void>((resolve) => {
              finish = resolve;
            });
            writer.write({
              type: "data-answer",
              id: "answer",
              data: { status: "complete", answer },
            });
            writer.write({ type: "finish", finishReason: "stop" });
          },
        }),
      }),
    ),
  );
  const sending = old.sendMessage(message);
  while (!finish) await new Promise((resolve) => setImmediate(resolve));
  await old.stop();
  const fresh = conversation(
    async () => "test-token",
    authorized(async () => response(answer)),
  );
  await fresh.sendMessage(message);
  finish();
  await sending;
  assert.equal(exchanges(fresh.messages).length, 1);
  assert.equal(exchanges(fresh.messages)[0].complete, true);
  assert.equal(exchanges(old.messages)[0].complete, false);
});

const challenge = () =>
  Response.json({ verificationRequired: true }, { status: 403 });
const posted = "POST /api/answer";
const checked = "GET /api/answer/access";
const verified = "POST /api/answer/access";

test("first visit sends directly, third submission in a minute checks access and reuses the handshake", async () => {
  const calls: string[] = [];
  const chat = conversation(
    async () => "single-use-turnstile-token",
    async (url, init) => {
      const call = `${init?.method} ${url}`;
      calls.push(call);
      const token = new Headers(init?.headers).get("x-turnstile-token");
      if (call === checked) return new Response(null, { status: 401 });
      if (call === verified) {
        assert.equal(token, "single-use-turnstile-token");
        return new Response(null, { status: 204 });
      }
      assert.equal(token, null);
      return response(answer);
    },
  );
  for (let i = 0; i < 4; i++) await chat.sendMessage(message);
  assert.deepEqual(calls, [posted, posted, checked, verified, posted, posted]);
  assert.ok(exchanges(chat.messages).every((m) => m.complete));
});

test("the rolling window drops submissions at 60 seconds and a valid pass skips the widget", async (t) => {
  const calls: string[] = [];
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const chat = conversation(
    async () => assert.fail(),
    async (url, init) => {
      const call = `${init?.method} ${url}`;
      calls.push(call);
      if (call === checked) return new Response(null, { status: 204 });
      return response(answer);
    },
  );
  for (now of [0, 1, 60_000, 60_000]) await chat.sendMessage(message);
  assert.deepEqual(calls, [posted, posted, posted, checked, posted]);
});

for (const repeatChallenge of [false, true])
  test(`an explicit 403 replays the identical submission once, repeat challenge = ${repeatChallenge}`, async () => {
    const requests: RequestInit[] = [];
    const calls: string[] = [];
    const chat = conversation(
      async () => "token",
      async (url, init) => {
        const call = `${init?.method} ${url}`;
        calls.push(call);
        if (call === verified) return new Response(null, { status: 204 });
        requests.push(init!);
        return requests.length === 1 || repeatChallenge
          ? challenge()
          : response(answer);
      },
    );
    await chat.sendMessage(message);
    assert.deepEqual(calls, [posted, verified, posted]);
    assert.equal(requests[0].body, requests[1].body);
    assert.equal(requests[0].signal, requests[1].signal);
    assert.equal(exchanges(chat.messages).length, 1);
    assert.equal(exchanges(chat.messages)[0].complete, !repeatChallenge);
    if (repeatChallenge)
      assert.equal(
        exchanges(chat.messages)[0].error,
        answerErrors.verification,
      );
  });

test("a proactive handshake consumes the only attempt even if the server challenges again", async () => {
  const calls: string[] = [];
  const chat = conversation(
    async () => "token",
    async (url, init) => {
      const call = `${init?.method} ${url}`;
      calls.push(call);
      if (call === checked) return new Response(null, { status: 401 });
      if (call === verified) return new Response(null, { status: 204 });
      return calls.length <= 2 ? response(answer) : challenge();
    },
  );
  for (let i = 0; i < 3; i++) await chat.sendMessage(message);
  assert.deepEqual(calls, [posted, posted, checked, verified, posted]);
  assert.equal(exchanges(chat.messages)[2].error, answerErrors.verification);
});

for (const [label, reply, expected] of [
  [
    "plain 403",
    () => new Response("Forbidden", { status: 403 }),
    answerErrors.verification,
  ],
  [
    "hard denial",
    () => Response.json({ verificationRequired: false }, { status: 403 }),
    answerErrors.verification,
  ],
  [
    "invalid signal",
    () => Response.json({ verificationRequired: "true" }, { status: 403 }),
    answerErrors.verification,
  ],
  [
    "WAF 429",
    () => new Response("PRIVATE", { status: 429 }),
    answerErrors.limited,
  ],
  [
    "budget 402",
    () => new Response(null, { status: 402 }),
    answerErrors.budget,
  ],
  ["503", () => new Response(null, { status: 503 }), answerErrors.unavailable],
  ["502", () => new Response(null, { status: 502 }), answerErrors.failed],
  [
    "network error",
    () => {
      throw new Error("PRIVATE");
    },
    answerErrors.failed,
  ],
  [
    "stream error",
    () =>
      createUIMessageStreamResponse({
        stream: createUIMessageStream<AnswerMessage>({
          execute: ({ writer }) => {
            writer.write({ type: "start" });
            writer.write({ type: "error", errorText: answerErrors.budget });
          },
        }),
      }),
    answerErrors.budget,
  ],
] as const)
  test(`${label} ends the submission without a handshake or retry`, async () => {
    const calls: string[] = [];
    const chat = conversation(
      async () => assert.fail(),
      async (url, init) => {
        calls.push(`${init?.method} ${url}`);
        return reply();
      },
    );
    await chat.sendMessage(message);
    assert.deepEqual(calls, [posted]);
    const exchange = exchanges(chat.messages)[0];
    assert.equal(exchange.error, expected);
    assert.equal(exchange.complete, false);
    assert.equal(exchange.answer, undefined);
  });

for (const [stage, status, expected] of [
  [checked, 429, answerErrors.limited],
  [checked, 503, answerErrors.unavailable],
  [verified, 403, answerErrors.verification],
  [verified, 503, answerErrors.unavailable],
] as const)
  test(`${stage} failure ${status} prevents generation`, async () => {
    const calls: string[] = [];
    const chat = conversation(
      async () => "token",
      async (url, init) => {
        const call = `${init?.method} ${url}`;
        calls.push(call);
        if (call === posted) return response(answer);
        return new Response(null, { status: stage === call ? status : 401 });
      },
    );
    for (let i = 0; i < 3; i++) await chat.sendMessage(message);
    assert.deepEqual(
      calls,
      stage === checked
        ? [posted, posted, checked]
        : [posted, posted, checked, verified],
    );
    assert.equal(exchanges(chat.messages)[2].error, expected);
  });

for (const stage of ["challenge", "token", "handshake", "check"] as const)
  test(`cancelling during ${stage} prevents late verification or replay`, async () => {
    const ready = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const calls: string[] = [];
    async function pause() {
      ready.resolve();
      await release.promise;
    }
    const chat = conversation(
      async () => {
        if (stage === "token") await pause();
        return "token";
      },
      async (url, init) => {
        const call = `${init?.method} ${url}`;
        calls.push(call);
        if (stage === "check") {
          if (call === posted) return response(answer);
          await pause();
          return new Response(null, { status: 401 });
        }
        if (call === posted) {
          if (stage === "challenge") await pause();
          return challenge();
        }
        if (stage === "handshake") await pause();
        return new Response(null, { status: 204 });
      },
    );
    if (stage === "check") {
      await chat.sendMessage(message);
      await chat.sendMessage(message);
    }
    const sending = chat.sendMessage(message);
    await ready.promise;
    await chat.stop();
    release.resolve();
    await sending;
    const expected = {
      challenge: [posted],
      token: [posted],
      handshake: [posted, verified],
      check: [posted, posted, checked],
    };
    assert.deepEqual(calls, expected[stage]);
    assert.equal(exchanges(chat.messages).at(-1)?.complete, false);
  });
