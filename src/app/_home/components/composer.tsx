"use client";

import { ArrowUp, CloudSun } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { MAX_QUESTION_LENGTH, normalizeQuestion } from "@/lib/answer/contract";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { commandOptions, parseCommand, type Skill } from "../commands";

type Composition = { mode: "text" } | { mode: "pill"; text: string };

export function Composer({
  submitDisabled,
  value,
  onChange,
  onSubmit,
  onSkill,
}: {
  submitDisabled: boolean;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
  onSkill: (skill: Skill) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const dismissedAt = useRef<number | null>(null);
  const composing = useRef(false);
  const compositionMode = useRef<Composition["mode"] | null>(null);
  const compositionEndedAt = useRef<number | null>(null);
  const [composition, setComposition] = useState<Composition | null>(null);
  const [selection, setSelection] = useState<[number, number]>();
  const [index, setIndex] = useState(0);
  const text = normalizeQuestion(value);
  const parsed = parseCommand(value);
  const matchedSkill =
    parsed?.command && !parsed.args && !/\s$/.test(value)
      ? parsed.command
      : undefined;
  const activeSkill = composition?.mode === "text" ? undefined : matchedSkill;
  const options =
    !activeSkill && selection ? commandOptions(value, ...selection) : [];
  const selected = options[index];

  function suggest(field: HTMLInputElement) {
    if (composing.current) return;
    dismissedAt.current = null;
    setSelection([field.selectionStart!, field.selectionEnd!]);
    setIndex(0);
  }

  function complete(option: (typeof options)[number]) {
    if (composing.current) return;
    setSelection(undefined);
    setComposition(null);
    const next = parseCommand(option.value);
    const becomesPill =
      Boolean(next?.command && !next.args) && !/\s$/.test(option.value);
    caret.current = becomesPill ? 0 : option.caret;
    onChange(option.value);
  }

  function unwrapSkill(skill: Skill, suffix: string) {
    const unwrapped = `/${skill.name}${suffix}`.slice(0, MAX_QUESTION_LENGTH);
    caret.current = unwrapped.length;
    setSelection(undefined);
    setComposition(null);
    onChange(unwrapped);
  }

  function finishComposition(field: HTMLInputElement, endedAt?: number) {
    const wasComposing = composing.current;
    const mode = compositionMode.current;
    composing.current = false;
    compositionMode.current = null;
    if (endedAt !== undefined) compositionEndedAt.current = endedAt;
    setComposition(null);
    if (!wasComposing && !mode) return;
    const current = field.value;
    if (mode === "pill" && matchedSkill) {
      if (current) unwrapSkill(matchedSkill, current);
      return;
    }
    if (current !== value) onChange(current);
    const next = parseCommand(current);
    const becomesPill =
      Boolean(next?.command && !next.args) && !/\s$/.test(current);
    if (becomesPill) {
      caret.current = 0;
      setSelection(undefined);
    } else if (document.activeElement === field) {
      suggest(field);
    }
  }

  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.focus();
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value, activeSkill]);

  function recentlyComposed(time: number) {
    return (
      compositionEndedAt.current !== null &&
      Math.abs(time - compositionEndedAt.current) < 500
    );
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    const { key, nativeEvent } = event;
    if (
      nativeEvent.isComposing ||
      nativeEvent.keyCode === 229 ||
      composing.current ||
      (key === "Enter" && (event.repeat || recentlyComposed(event.timeStamp)))
    ) {
      if (key === "Enter") event.preventDefault();
      return;
    }
    if (activeSkill && key === "Backspace") {
      event.preventDefault();
      caret.current = 0;
      setComposition(null);
      onChange("");
      return;
    }
    if (!selected) return;
    const plainTab =
      key === "Tab" &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey;
    if (key === "Escape") {
      // React can emit select on Escape keyup after focus returns to the input.
      dismissedAt.current = event.currentTarget.selectionStart;
      setSelection(undefined);
    } else if (key === "Enter" || plainTab) complete(selected);
    else if (key === "ArrowUp" || key === "ArrowDown") {
      const step = key === "ArrowUp" ? -1 : 1;
      setIndex((index + step + options.length) % options.length);
    } else return;
    event.preventDefault();
  }

  function submit() {
    if (!text || submitDisabled || composing.current) return;
    setSelection(undefined);
    setComposition(null);
    if (!parsed) onSubmit(text);
    else if (parsed.command && !parsed.args) onSkill(parsed.command);
  }

  return (
    <form
      className="field-shell relative mt-3.5 flex min-h-14 items-center gap-2.5 rounded-composer p-2 pl-3.5 sm:min-h-[60px] sm:px-2.5 sm:pl-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!recentlyComposed(event.timeStamp)) submit();
      }}
    >
      <label htmlFor="question" className="sr-only">
        Ask a question
      </label>
      {activeSkill && (
        <span
          data-testid="active-skill-pill"
          aria-hidden
          onMouseDown={(event) => {
            event.preventDefault();
            input.current?.focus();
          }}
          onClick={() => input.current?.focus()}
          className="inline-flex shrink-0 cursor-text items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1 font-mono text-body font-medium text-accent-ink dark:bg-accent/15"
        >
          <CloudSun className="size-4 shrink-0" strokeWidth={1.75} />
          <span translate="no">{activeSkill.name}</span>
        </span>
      )}
      <Input
        ref={input}
        id="question"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!selected}
        aria-controls={selected ? "commands" : undefined}
        aria-activedescendant={
          selected ? `command-${selected.name}` : undefined
        }
        aria-describedby={
          selected
            ? "command-hint"
            : activeSkill
              ? "active-skill-hint"
              : undefined
        }
        value={
          activeSkill
            ? composition?.mode === "pill"
              ? composition.text
              : ""
            : value
        }
        onInput={(event) => {
          const native = event.nativeEvent;
          if (!("isComposing" in native)) return;
          if (!native.isComposing && composing.current) {
            finishComposition(event.currentTarget);
          }
        }}
        onChange={(event) => {
          const native = event.nativeEvent;
          const isComposing =
            "isComposing" in native
              ? Boolean(native.isComposing)
              : composing.current;
          if (isComposing) {
            if (!composing.current) {
              const mode = activeSkill ? "pill" : "text";
              composing.current = true;
              compositionMode.current = mode;
            }
            setSelection(undefined);
            if (compositionMode.current === "pill") {
              setComposition({ mode: "pill", text: event.target.value });
              return;
            }
            setComposition((prev) =>
              prev?.mode === "text" ? prev : { mode: "text" },
            );
            onChange(event.target.value);
            return;
          }
          if (composing.current) {
            finishComposition(event.currentTarget);
            return;
          }
          if (activeSkill) {
            unwrapSkill(activeSkill, event.target.value);
            return;
          }
          suggest(event.currentTarget);
          onChange(event.target.value);
        }}
        onSelect={({ currentTarget }) => {
          if (activeSkill) return;
          if (currentTarget.selectionStart !== dismissedAt.current)
            suggest(currentTarget);
        }}
        onFocus={(event) => {
          if (!activeSkill) suggest(event.currentTarget);
        }}
        onBlur={(event) => {
          setSelection(undefined);
          if (composing.current) finishComposition(event.currentTarget);
        }}
        maxLength={
          activeSkill
            ? MAX_QUESTION_LENGTH - activeSkill.name.length - 1
            : MAX_QUESTION_LENGTH
        }
        autoComplete="off"
        placeholder={activeSkill ? "" : "What would you like to know?"}
        data-focus-ring="none"
        className={cn(
          "h-9 min-w-0 border-0 bg-transparent px-0 text-base shadow-none ring-0 placeholder:font-mono placeholder:text-body focus-visible:border-transparent sm:text-body dark:bg-transparent",
          !activeSkill && "pl-0.5 sm:pl-1",
        )}
        onCompositionStart={() => {
          const mode = activeSkill ? "pill" : "text";
          composing.current = true;
          compositionMode.current = mode;
          compositionEndedAt.current = null;
          setSelection(undefined);
          setComposition(
            mode === "pill" ? { mode: "pill", text: "" } : { mode: "text" },
          );
        }}
        onCompositionEnd={(event) => {
          finishComposition(event.currentTarget, event.timeStamp);
        }}
        onKeyDown={keyDown}
      />
      <Button
        type="submit"
        size="icon"
        disabled={!text || submitDisabled}
        aria-label="Send question"
        className="size-10 rounded-full bg-foreground text-background shadow-none hover:bg-accent disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      >
        <ArrowUp className="size-5" strokeWidth={1.7} />
      </Button>
      {selected && (
        <span id="command-hint" className="sr-only">
          Press Enter or Tab to complete. Escape closes the menu.
        </span>
      )}
      {activeSkill && (
        <span id="active-skill-hint" className="sr-only">
          Active skill /{activeSkill.name}. Press Enter to run, or Backspace to
          remove.
        </span>
      )}
      {selected && (
        <ul
          id="commands"
          role="listbox"
          aria-label="Commands"
          className="absolute inset-x-0 bottom-full z-20 mb-2 rounded-panel border bg-background p-1.5 shadow-md"
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, i) => (
            <li
              key={option.name}
              id={`command-${option.name}`}
              role="option"
              aria-selected={i === index}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 aria-selected:bg-muted"
              onPointerMove={() => setIndex(i)}
              onClick={() => complete(option)}
            >
              <span
                aria-hidden
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent dark:bg-accent/15"
              >
                <CloudSun className="size-5" strokeWidth={1.65} />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className="block font-mono text-card-title leading-5 font-semibold tracking-tight text-foreground"
                  translate="no"
                >
                  <span className="text-accent">/</span>
                  {option.name}
                </span>
                <span className="mt-0.5 block text-footnote text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
