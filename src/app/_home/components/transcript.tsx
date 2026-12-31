"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { cn, textLanguage } from "@/lib/utils";
import { topicById } from "../topics";
import { AnswerContent } from "./answer-content";
import { WeatherExchange } from "./weather-card";
import type { AnswerExchange, Message, PublicCatalog, TopicId } from "../types";

function ExchangeBody({
  message,
  catalog,
}: {
  message: AnswerExchange;
  catalog: PublicCatalog;
}) {
  return (
    <>
      {message.text && <AnswerContent message={message} catalog={catalog} />}
      {message.error ? (
        <p
          role="alert"
          className={cn("text-body text-accent", message.text && "mt-3")}
        >
          {message.error}
        </p>
      ) : !message.text ? (
        <p
          data-testid="waiting-indicator"
          aria-hidden
          className="flex items-center gap-2 font-mono text-code text-muted-foreground"
        >
          <span>One moment</span>
          <span className="waiting-dots">
            <span className="waiting-dot" />
            <span className="waiting-dot" />
            <span className="waiting-dot" />
          </span>
        </p>
      ) : null}
    </>
  );
}

// Reuses WeatherExchange visual grammar (VIS-02/03/04, TYPE-01, A11Y-01/02)
// so Topic cards and /weather share one left-aligned shortcut capsule family.
function TopicExchange({
  message,
  topicId,
  catalog,
}: {
  message: AnswerExchange;
  topicId: TopicId;
  catalog: PublicCatalog;
}) {
  const topic = topicById[topicId];
  const Icon = topic.icon;
  return (
    <>
      <h2
        lang="en"
        aria-label={`Topic ${topic.label}`}
        className="mb-2.5 flex items-center gap-2 font-mono text-code text-muted-foreground"
      >
        <span>Topic</span>{" "}
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-2 py-0.5 font-mono text-code font-medium text-accent-ink dark:bg-accent/15">
          <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>{topic.label}</span>
        </span>
      </h2>
      <div className="ml-1 min-w-0 border-l border-border-strong pl-3.5">
        <ExchangeBody message={message} catalog={catalog} />
      </div>
    </>
  );
}

export function Transcript({
  messages,
  catalog,
  scrollPositionRef,
}: {
  messages: readonly Message[];
  catalog: PublicCatalog;
  scrollPositionRef: RefObject<{ messageId?: string; top: number }>;
}) {
  const scrollArea = useRef<HTMLDivElement>(null);
  const fadeTop = useRef<HTMLDivElement>(null);
  const fadeBottom = useRef<HTMLDivElement>(null);
  const latestExchange = useRef<HTMLElement>(null);
  const previousMessageId = useRef<string | null>(null);
  const followOutput = useRef(true);
  useLayoutEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    const messageId = messages.at(-1)?.id;
    if (
      previousMessageId.current === null &&
      scrollPositionRef.current.messageId === messageId
    ) {
      area.scrollTop = scrollPositionRef.current.top;
      followOutput.current =
        area.scrollHeight - area.clientHeight - area.scrollTop < 48;
    } else if (previousMessageId.current !== messageId) {
      area.scrollTop = latestExchange.current?.offsetTop ?? 0;
      followOutput.current = true;
    } else if (followOutput.current) {
      area.scrollTop = area.scrollHeight;
    }
    scrollPositionRef.current = { messageId, top: area.scrollTop };
    previousMessageId.current = messageId ?? null;
    syncScrollFade(area, fadeTop.current, fadeBottom.current);
  }, [messages, scrollPositionRef]);
  useEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    const update = () =>
      syncScrollFade(area, fadeTop.current, fadeBottom.current);
    const observer = new ResizeObserver(update);
    observer.observe(area);
    const content = area.firstElementChild;
    if (content) observer.observe(content);
    update();
    return () => observer.disconnect();
  }, []);
  return (
    <div className="relative min-h-0 flex-1">
      <section
        ref={scrollArea}
        onScroll={(event) => {
          const area = event.currentTarget;
          followOutput.current =
            area.scrollHeight - area.clientHeight - area.scrollTop < 48;
          scrollPositionRef.current.top = area.scrollTop;
          syncScrollFade(area, fadeTop.current, fadeBottom.current);
        }}
        aria-label="Conversation"
        tabIndex={0}
        className="h-full min-h-0 overflow-y-auto overscroll-contain py-6 [scrollbar-width:none] sm:py-8"
      >
        <div className="relative space-y-9">
          {messages.map((message, index) => (
            <article
              key={message.id}
              ref={index === messages.length - 1 ? latestExchange : undefined}
              className="min-w-0 animate-enter [overflow-wrap:anywhere]"
              data-testid="exchange"
            >
              {message.skill === "weather" ? (
                <WeatherExchange message={message} />
              ) : message.topic ? (
                <TopicExchange
                  message={message}
                  topicId={message.topic}
                  catalog={catalog}
                />
              ) : (
                <>
                  <h2
                    lang={textLanguage(message.question)}
                    className="mb-6 ml-auto w-fit max-w-[85%] rounded-bubble rounded-br-sm bg-muted px-[18px] py-3 text-body"
                  >
                    {message.question}
                  </h2>
                  <ExchangeBody message={message} catalog={catalog} />
                </>
              )}
            </article>
          ))}
        </div>
      </section>
      <div
        ref={fadeTop}
        aria-hidden
        data-testid="scroll-fade-top"
        data-visible="false"
        className="scroll-fade scroll-fade-top"
      />
      <div
        ref={fadeBottom}
        aria-hidden
        data-testid="scroll-fade-bottom"
        data-visible="false"
        className="scroll-fade scroll-fade-bottom"
      />
    </div>
  );
}

function syncScrollFade(
  area: HTMLElement,
  top: HTMLElement | null,
  bottom: HTMLElement | null,
) {
  const maxScroll = area.scrollHeight - area.clientHeight;
  const atTop = area.scrollTop <= 1;
  const atBottom = area.scrollTop >= maxScroll - 1;
  if (top) top.dataset.visible = String(maxScroll > 1 && !atTop);
  if (bottom) bottom.dataset.visible = String(maxScroll > 1 && !atBottom);
}
