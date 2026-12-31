import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  answerDataSchema,
  answerErrors,
  questionTextOf,
  type AnswerMessage,
  type AnswerRequest,
} from "@/lib/answer/schema";
import { resolveReference } from "./catalog";
import type { Message, PublicCatalog } from "./types";

// AI SDK 7 types use the data name; its stream reader looks up the full part type.
const answerPartSchemas = {
  answer: answerDataSchema,
  "data-answer": answerDataSchema,
};

function responseError(status: number): Error {
  switch (status) {
    case 400:
      return new Error(answerErrors.invalid);
    case 402:
      return new Error(answerErrors.budget);
    case 403:
      return new Error(answerErrors.verification);
    case 429:
      return new Error(answerErrors.limited);
    case 503:
      return new Error(answerErrors.unavailable);
    default:
      return new Error(answerErrors.failed);
  }
}

export function exchanges(messages: readonly AnswerMessage[]): Message[] {
  const result: Message[] = [];
  for (const message of messages) {
    if (message.role === "user" && message.metadata) {
      const { question } = message.metadata;
      result.push({
        id: message.id,
        question: questionTextOf(question),
        ...(question.type === "topic" && { topic: question.topic }),
        complete: message.metadata.outcome === "success",
        error: message.metadata.error,
      });
    } else if (message.role === "assistant") {
      const exchange = result.at(-1);
      const part = message.parts.find((p) => p.type === "data-answer");
      if (exchange && !exchange.skill && part?.type === "data-answer") {
        exchange.text =
          part.data.status === "streaming"
            ? part.data.text
            : part.data.answer.text;
        if (part.data.status === "complete" && exchange.complete)
          exchange.answer = part.data.answer;
      }
    }
  }
  return result;
}

export function answerRequest(
  messages: readonly AnswerMessage[],
): AnswerRequest {
  const current = messages.findLast((m) => m.role === "user");
  if (!current?.metadata) throw new Error(answerErrors.invalid);
  return { question: current.metadata.question };
}

async function verificationRequired(response: Response) {
  if (response.status !== 403) return false;
  const body: unknown = await response.json().catch(() => null);
  return (
    body !== null &&
    typeof body === "object" &&
    "verificationRequired" in body &&
    body.verificationRequired === true
  );
}

// Anomaly-only Turnstile (T1b): never count or proactively challenge on the client;
// only verify when the server explicitly returns 403 { verificationRequired: true }.
export function createAnswerTransport(
  getToken: (signal?: AbortSignal | null) => Promise<string>,
  fetcher: typeof fetch = fetch,
) {
  async function verify(signal?: AbortSignal | null) {
    signal?.throwIfAborted();
    const token = await getToken(signal);
    signal?.throwIfAborted();
    const handshake = await fetcher("/api/answer/access", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "x-turnstile-token": token },
      signal,
    });
    signal?.throwIfAborted();
    if (handshake.status !== 204) throw responseError(handshake.status);
  }

  return new DefaultChatTransport<AnswerMessage>({
    api: "/api/answer",
    credentials: "same-origin",
    prepareSendMessagesRequest: ({ messages }) => ({
      body: answerRequest(messages),
    }),
    fetch: async (url, init) => {
      const signal = init?.signal;
      signal?.throwIfAborted();
      let response = await fetcher(url, init);
      if (await verificationRequired(response)) {
        await verify(signal);
        signal?.throwIfAborted();
        response = await fetcher(url, init);
      }
      if (!response.ok) throw responseError(response.status);
      return response;
    },
  });
}

export function createConversation(
  catalog: PublicCatalog,
  transport: DefaultChatTransport<AnswerMessage>,
) {
  function mark(outcome: "success" | "failed", error?: string) {
    const current = chat.messages.findLast((m) => m.role === "user");
    if (!current?.metadata) return;
    const { question } = current.metadata;
    chat.messages = chat.messages.map((m) =>
      m.id === current.id
        ? {
            ...m,
            metadata: { question, outcome, error },
          }
        : m,
    );
  }
  const chat = new Chat<AnswerMessage>({
    dataPartSchemas: answerPartSchemas,
    transport,
    onError: (error) =>
      mark(
        "failed",
        Object.values(answerErrors).some((text) => text === error.message)
          ? error.message
          : answerErrors.failed,
      ),
    onFinish: ({ message, isAbort, isError, isDisconnect, finishReason }) => {
      const part = message.parts.find((p) => p.type === "data-answer");
      if (
        !isAbort &&
        !isError &&
        !isDisconnect &&
        finishReason === "stop" &&
        part?.type === "data-answer" &&
        part.data.status === "complete"
      ) {
        try {
          part.data.answer.references.forEach((ref) =>
            resolveReference(ref, catalog),
          );
          mark("success");
          return;
        } catch {
          /* A stale browser catalog must not create broken cards. */
        }
      }
      const error = chat.messages.findLast((m) => m.role === "user")?.metadata
        ?.error;
      mark("failed", error ?? answerErrors.failed);
    },
  });
  return chat;
}
