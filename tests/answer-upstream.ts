import { createGateway } from "ai";

// Exercise the real Gateway transport with a controlled v4 language-model stream.
export function gatewayResponse(
  output: string,
  options: {
    finish?: string;
    error?: boolean;
    errorStatus?: number;
    status?: number;
    warning?: boolean;
    generationId?: string;
    usage?: boolean;
  } = {},
) {
  if (options.status)
    return Response.json(
      {
        error: {
          message: "PRIVATE provider detail",
          type:
            options.status === 402
              ? "quota_for_entity_exceeded"
              : "server_error",
        },
        generationId: "gen_01ARZ3NDEKTSV4RRFFQ69G5FAW",
      },
      { status: options.status },
    );

  const events: unknown[] = [
    {
      type: "stream-start",
      warnings: options.warning
        ? [{ type: "other", message: "PRIVATE_MARKER" }]
        : [],
    },
    { type: "text-start", id: "test" },
  ];
  if (options.error)
    events.push({
      type: "error",
      error: {
        message: "PRIVATE provider detail",
        ...(options.errorStatus === undefined
          ? {}
          : { statusCode: options.errorStatus }),
      },
    });
  for (let i = 0; i < output.length; i += 7)
    events.push({
      type: "text-delta",
      id: "test",
      delta: output.slice(i, i + 7),
    });
  events.push(
    { type: "text-end", id: "test" },
    {
      type: "finish",
      finishReason: { unified: options.finish ?? "stop" },
      usage:
        options.usage === false
          ? { inputTokens: {}, outputTokens: {} }
          : {
              inputTokens: { total: 123, cacheRead: 45 },
              outputTokens: { total: 17 },
              raw: { private: "PRIVATE raw usage" },
            },
      providerMetadata:
        options.usage === false
          ? undefined
          : {
              gateway: {
                generationId:
                  options.generationId ?? "gen_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                gatewayCost: "0.00023",
                cost: "0.00020",
                routing: { private: "PRIVATE metadata" },
              },
            },
    },
  );
  const bytes = new TextEncoder().encode(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
  );
  return new Response(
    new ReadableStream({
      start(controller) {
        // Deliberately split UTF-8 and JSON tokens across transport chunks.
        for (let i = 0; i < bytes.length; i += 19)
          controller.enqueue(bytes.slice(i, i + 19));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

export function fakeGateway(
  output: string,
  options: Parameters<typeof gatewayResponse>[1] & {
    inspect?: (request: Record<string, unknown>) => void;
  } = {},
) {
  return createGateway({
    apiKey: "fixture",
    fetch: async (_url, init) => {
      options.inspect?.(JSON.parse(String(init?.body)));
      return gatewayResponse(output, options);
    },
  })("deepseek/deepseek-v4.1-flash");
}
