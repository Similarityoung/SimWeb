"use client";

import { useLayoutEffect } from "react";
import { useConversation } from "./use-conversation";
import type { Message, PublicCatalog, Question } from "./types";

export type RuntimeSnapshot = {
  messages: readonly Message[];
  pending: boolean;
  status: string;
};

export type RuntimeActions = {
  submit: (question: Question) => void;
  clear: () => void;
};

export function ConversationRuntime({
  catalog,
  getToken,
  onSnapshot,
  onBind,
}: {
  catalog: PublicCatalog;
  getToken: (signal?: AbortSignal | null) => Promise<string>;
  onSnapshot: (snapshot: RuntimeSnapshot) => void;
  onBind: (actions: RuntimeActions | null) => void;
}) {
  const { messages, pending, status, submit, clear } = useConversation(
    catalog,
    getToken,
  );

  useLayoutEffect(() => {
    onBind({ submit, clear });
    return () => onBind(null);
  }, [clear, onBind, submit]);

  useLayoutEffect(() => {
    onSnapshot({ messages, pending, status });
  }, [messages, onSnapshot, pending, status]);

  return null;
}
