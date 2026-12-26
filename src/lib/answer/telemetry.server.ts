import "server-only";
import type { LanguageModelUsage, ProviderMetadata } from "ai";
import { ANSWER_MODEL } from "@/config/ai.server";
import type { assessRisk } from "./access-pass.server";

type Outcome =
  | "success"
  | "model_error"
  | "rate_limited"
  | "budget_exceeded"
  | "timeout"
  | "aborted"
  | "invalid"
  | "verification_denied"
  | "unavailable";

function numeric(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function costUsd(value: unknown) {
  return typeof value === "string" && value.trim()
    ? numeric(Number(value))
    : numeric(value);
}

const gatewayGenerationIdPattern = /^gen_[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

export class AnswerTelemetry {
  private readonly start = performance.now();
  private ttftMs: number | null = null;
  private inputTokens: number | null = null;
  private outputTokens: number | null = null;
  private cacheReadTokens: number | null = null;
  private costUsd: number | null = null;
  private generationId: unknown;
  verificationDecision: ReturnType<typeof assessRisk> | "denied" = "denied";

  firstText() {
    this.ttftMs ??= Math.round(performance.now() - this.start);
  }

  recordUsage(usage: LanguageModelUsage, metadata?: ProviderMetadata) {
    try {
      this.inputTokens = numeric(usage.inputTokens);
      this.outputTokens = numeric(usage.outputTokens);
      this.cacheReadTokens = numeric(usage.inputTokenDetails?.cacheReadTokens);
      const gateway = metadata?.gateway;
      this.generationId = gateway?.generationId;
      this.costUsd = costUsd(gateway?.gatewayCost ?? gateway?.cost);
    } catch {
      // Preserve any available metrics if the provider omits or corrupts metadata.
    }
  }

  finish(
    outcome: Outcome,
    rateLimitDecision:
      "passed" | "app_rejected" | "upstream_429" | "gateway_402" = "passed",
    errorGenerationId?: string,
  ) {
    try {
      const id = errorGenerationId ?? this.generationId;
      console.info(
        JSON.stringify({
          event: "ai_request",
          requestId: crypto.randomUUID(),
          endpoint: "answer",
          model: ANSWER_MODEL,
          gatewayGenerationId:
            typeof id === "string" && gatewayGenerationIdPattern.test(id)
              ? id
              : null,
          region: process.env.VERCEL_REGION ?? null,
          verificationDecision: this.verificationDecision,
          rateLimitDecision,
          outcome,
          ttftMs: outcome === "success" ? this.ttftMs : null,
          durationMs: Math.round(performance.now() - this.start),
          inputTokens: this.inputTokens,
          outputTokens: this.outputTokens,
          cacheReadTokens: this.cacheReadTokens,
          costUsd: this.costUsd,
        }),
      );
    } catch {
      // Observability must never change the HTTP or stream result.
    }
  }
}
