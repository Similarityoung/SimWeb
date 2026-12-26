"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { usePathname } from "next/navigation";
import { initialVisit, nextVisit, type HomeVisit } from "./home-visit";
import { useTurnstile } from "./use-turnstile";
import { useSkills } from "./use-skills";
import type { Skill } from "./commands";
import type { RuntimeActions, RuntimeSnapshot } from "./conversation-runtime";
import type { Message, PublicCatalog, Question } from "./types";

const ConversationRuntime = dynamic(
  () => import("./conversation-runtime").then((mod) => mod.ConversationRuntime),
  { ssr: false },
);

const IDLE_SNAPSHOT: RuntimeSnapshot = {
  messages: [],
  pending: false,
  status: "ready",
};

type HomeConversationContext = {
  messages: readonly Message[];
  pending: boolean;
  status: string;
  submit: (question: Question, catalog: PublicCatalog) => void;
  runSkill: (skill: Skill) => void;
  clear: () => void;
  activate: (catalog: PublicCatalog) => void;
  arrival: HomeVisit["arrival"];
  scrollPositionRef: RefObject<{ messageId?: string; top: number }>;
};

const ConversationContext = createContext<HomeConversationContext | null>(null);

export function ConversationProvider({ children }: { children: ReactNode }) {
  const turnstile = useTurnstile();
  const [runtimeCatalog, setRuntimeCatalog] = useState<PublicCatalog | null>(
    null,
  );
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>(IDLE_SNAPSHOT);
  const [queuedPending, setQueuedPending] = useState(false);
  const actionsRef = useRef<RuntimeActions | null>(null);
  const queuedQuestionRef = useRef<Question | null>(null);
  const scrollPositionRef = useRef<{ messageId?: string; top: number }>({
    top: 0,
  });
  const pathname = usePathname();
  const [visit, setVisit] = useState(() => initialVisit(pathname));
  const current = nextVisit(visit, pathname);
  if (current !== visit) setVisit(current);

  const activate = useCallback((catalog: PublicCatalog) => {
    setRuntimeCatalog((existing) => existing ?? catalog);
  }, []);

  const onBind = useCallback((actions: RuntimeActions | null) => {
    actionsRef.current = actions;
    if (actions && queuedQuestionRef.current) {
      const next = queuedQuestionRef.current;
      queuedQuestionRef.current = null;
      setQueuedPending(false);
      actions.submit(next);
    }
  }, []);

  const submit = useCallback((question: Question, catalog: PublicCatalog) => {
    setRuntimeCatalog((existing) => existing ?? catalog);
    if (actionsRef.current) {
      actionsRef.current.submit(question);
      return;
    }
    if (!queuedQuestionRef.current) {
      queuedQuestionRef.current = question;
      setQueuedPending(true);
    }
  }, []);

  const busy = snapshot.pending || queuedPending;
  const {
    messages,
    pending,
    run: runSkill,
    clear: clearSkills,
  } = useSkills(snapshot.messages, busy);
  const clear = useCallback(() => {
    clearSkills();
    queuedQuestionRef.current = null;
    setQueuedPending(false);
    if (actionsRef.current) actionsRef.current.clear();
    else setSnapshot(IDLE_SNAPSHOT);
  }, [clearSkills]);

  return (
    <ConversationContext
      value={{
        messages,
        pending: busy || pending,
        runSkill,
        status: snapshot.status,
        submit,
        clear,
        activate,
        arrival: current.arrival,
        scrollPositionRef,
      }}
    >
      {children}
      {runtimeCatalog && (
        <ConversationRuntime
          catalog={runtimeCatalog}
          getToken={turnstile.getToken}
          onSnapshot={setSnapshot}
          onBind={onBind}
        />
      )}
      {turnstile.widget}
    </ConversationContext>
  );
}

export function useHomeConversation() {
  const context = useContext(ConversationContext);
  if (!context)
    throw new Error("Home conversation requires ConversationProvider");
  return context;
}
