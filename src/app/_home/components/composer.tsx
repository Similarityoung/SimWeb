"use client";

import { ArrowUp } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { MAX_QUESTION_LENGTH, normalizeQuestion } from "@/lib/answer/contract";
import { Input } from "@/components/ui/input";
import { commandOptions, parseCommand, type Skill } from "../commands";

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
  const compositionEndedAt = useRef<number | null>(null);
  const [selection, setSelection] = useState<[number, number]>();
  const [index, setIndex] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const text = normalizeQuestion(value);
  const options = selection ? commandOptions(value, ...selection) : [];
  const selected = options[index];
  const parsed = parseCommand(value);
  const error =
    invalid &&
    parsed &&
    (!parsed.command
      ? "Unknown command. Type / for commands."
      : parsed.args
        ? `Usage: /${parsed.command.name} (no arguments)`
        : undefined);

  function suggest(field: HTMLInputElement) {
    if (composing.current) return;
    dismissedAt.current = null;
    setSelection([field.selectionStart!, field.selectionEnd!]);
    setIndex(0);
  }

  function complete(option: (typeof options)[number]) {
    if (composing.current) return;
    setSelection(undefined);
    setInvalid(false);
    caret.current = option.caret;
    onChange(option.value);
  }

  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.focus();
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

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
    if (!parsed) onSubmit(text);
    else if (!parsed.command || parsed.args) setInvalid(true);
    else onSkill(parsed.command);
  }

  return (
    <form
      className="field-shell relative mt-3.5 flex min-h-14 items-center gap-3 rounded-composer p-2 pl-4 sm:min-h-[60px] sm:px-2.5 sm:pl-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!recentlyComposed(event.timeStamp)) submit();
      }}
    >
      <label htmlFor="question" className="sr-only">
        Ask a question
      </label>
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
          selected ? "command-hint" : error ? "command-error" : undefined
        }
        value={value}
        onChange={(event) => {
          setInvalid(false);
          suggest(event.currentTarget);
          onChange(event.target.value);
        }}
        onSelect={({ currentTarget }) => {
          if (currentTarget.selectionStart !== dismissedAt.current)
            suggest(currentTarget);
        }}
        onFocus={(event) => suggest(event.currentTarget)}
        onBlur={() => setSelection(undefined)}
        maxLength={MAX_QUESTION_LENGTH}
        autoComplete="off"
        placeholder="What would you like to know?"
        data-focus-ring="none"
        className="h-9 min-w-0 border-0 bg-transparent px-0 text-base shadow-none ring-0 placeholder:font-mono placeholder:text-body focus-visible:border-transparent sm:text-body dark:bg-transparent"
        onCompositionStart={() => {
          composing.current = true;
          compositionEndedAt.current = null;
          setSelection(undefined);
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          compositionEndedAt.current = event.timeStamp;
          suggest(event.currentTarget);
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
      {selected ? (
        <ul
          id="commands"
          role="listbox"
          aria-label="Commands"
          className="absolute inset-x-0 bottom-full z-20 mb-2 rounded-panel border bg-background p-1 shadow-sm"
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, i) => (
            <li
              key={option.name}
              id={`command-${option.name}`}
              role="option"
              aria-selected={i === index}
              className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 rounded-lg px-3 py-2 text-body aria-selected:bg-muted"
              onPointerMove={() => setIndex(i)}
              onClick={() => complete(option)}
            >
              <span className="font-medium">/{option.name}</span>
              <span className="text-muted-foreground">
                {option.description}
              </span>
              {i === index && (
                <kbd
                  aria-hidden
                  className="ml-auto hidden font-mono text-code text-muted-foreground sm:block"
                >
                  Tab
                </kbd>
              )}
            </li>
          ))}
        </ul>
      ) : error ? (
        <p
          role="alert"
          id="command-error"
          className="absolute inset-x-0 bottom-full z-20 mb-2 rounded-panel border bg-background px-4 py-2 text-body"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}
