"use client";

import { Search, X } from "lucide-react";
import {
  useRef,
  type ChangeEventHandler,
  type CompositionEventHandler,
  type FormEventHandler,
} from "react";
import { Input } from "@/components/ui/input";
import type { WritingKind } from "@/lib/writing/types";

export function DirectorySearch({
  kind,
  value,
  disabled = false,
  onChange,
  onSubmit,
  onCompositionStart,
  onCompositionEnd,
  onClear,
}: {
  kind: WritingKind;
  value: string;
  disabled?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  onCompositionStart?: () => void;
  onCompositionEnd?: CompositionEventHandler<HTMLInputElement>;
  onClear?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const label = `Search ${kind === "notes" ? "Notes" : "Thoughts"}`;
  const showClear = Boolean(onClear && value);
  return (
    <form role="search" action={`/${kind}`} onSubmit={onSubmit} lang="en">
      <label htmlFor={`${kind}-search`} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted-foreground"
          strokeWidth={1.5}
          aria-hidden
        />
        <Input
          ref={inputRef}
          id={`${kind}-search`}
          name="q"
          type="search"
          value={value}
          disabled={disabled}
          readOnly={!onChange}
          onChange={onChange}
          onCompositionStart={onCompositionStart}
          onCompositionEnd={onCompositionEnd}
          placeholder={`Search ${kind}…`}
          data-focus-ring="none"
          className="field-shell h-11 rounded-lg pr-11 pl-10"
          autoComplete="off"
        />
        {showClear && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onClear?.();
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent/10 hover:text-accent"
          >
            <X className="size-4" strokeWidth={1.5} aria-hidden />
          </button>
        )}
      </div>
    </form>
  );
}
