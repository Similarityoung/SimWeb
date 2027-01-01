import { createUIMessageStreamResponse } from "ai";
import {
  answerRequestSchema,
  answerErrors,
  MAX_BODY_BYTES,
} from "@/lib/answer/schema";
import { createAnswerStream } from "@/lib/answer/service.server";
import { resolveTopicLanguage } from "@/lib/answer/language.server";
import { isAiEnabled } from "@/config/ai.server";
import { assessRisk, isSameOriginPost } from "@/lib/answer/access-pass.server";

import { AnswerTelemetry } from "@/lib/answer/telemetry.server";

export const maxDuration = 35;

const noStore = { "Cache-Control": "no-store" };

async function readLimitedBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Empty body");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw new Error("Body too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function POST(request: Request): Promise<Response> {
  const telemetry = new AnswerTelemetry();
  function reject(
    status: number,
    message: string,
    outcome:
      | "invalid"
      | "verification_denied"
      | "unavailable"
      | "model_error" = "invalid",
  ): Response {
    telemetry.finish(
      request.signal.aborted ? "aborted" : outcome,
      "app_rejected",
    );
    return Response.json(
      {
        error: message,
        ...(status === 403 && {
          verificationRequired: telemetry.verificationDecision === "challenged",
        }),
      },
      { status, headers: noStore },
    );
  }

  if (!isAiEnabled())
    return reject(503, answerErrors.unavailable, "unavailable");
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return reject(415, "Expected JSON.");
  if (!isSameOriginPost(request))
    return reject(
      403,
      "Cross-origin requests are not allowed.",
      "verification_denied",
    );
  let body: unknown;
  try {
    body = await readLimitedBody(request);
  } catch {
    return reject(400, answerErrors.invalid);
  }
  const parsed = answerRequestSchema.safeParse(body);
  if (!parsed.success) return reject(400, answerErrors.invalid);
  telemetry.verificationDecision = assessRisk(request);
  if (telemetry.verificationDecision === "challenged")
    return reject(403, answerErrors.verification, "verification_denied");
  const topicLanguage = resolveTopicLanguage(
    request.headers.get("accept-language"),
  );
  try {
    return createUIMessageStreamResponse({
      stream: createAnswerStream(
        parsed.data,
        request.signal,
        undefined,
        telemetry,
        topicLanguage,
      ),
      headers: noStore,
    });
  } catch {
    return reject(500, answerErrors.failed, "model_error");
  }
}
