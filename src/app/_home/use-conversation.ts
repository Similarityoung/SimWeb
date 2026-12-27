"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { questionTextOf, type Question } from "@/lib/answer/schema";
import {
  createAnswerTransport,
  createConversation,
  exchanges,
} from "./conversation";
import type { PublicCatalog } from "./types";

export function useConversation(
  catalog: PublicCatalog,
  getToken: (signal?: AbortSignal | null) => Promise<string>,
) {
  const [transport] = useState(() => createAnswerTransport(getToken));
  const [chat, setChat] = useState(() =>
    createConversation(catalog, transport),
  );
  const state = useChat({ chat });
  useEffect(
    () => () => {
      void chat.stop();
    },
    [chat],
  );
  const messages = useMemo(() => exchanges(state.messages), [state.messages]);
  const submit = useCallback(
    (question: Question) => {
      if (chat.status === "submitted" || chat.status === "streaming") return;
      void chat.sendMessage({
        role: "user",
        parts: [{ type: "text", text: questionTextOf(question) }],
        metadata: { question },
      });
    },
    [chat],
  );
  const clear = useCallback(() => {
    void chat.stop();
    // Each session owns its Chat. Late callbacks only mutate the retired instance.
    setChat(createConversation(catalog, transport));
  }, [catalog, chat, transport]);
  return {
    messages,
    pending: state.status === "submitted" || state.status === "streaming",
    status: state.status,
    submit,
    clear,
  };
}
