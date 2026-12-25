import { X } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
export { DirectoryFilters } from "./directory-filters";
export { DirectorySearch } from "./directory-search";
import { PageFrame, PageTitle } from "@/components/site/page-shell";
import {
  directoryHref,
  type DirectoryPage,
  type DirectoryQuery,
} from "@/lib/writing/directory";
import type { WritingKind } from "@/lib/writing/types";
import { cn } from "@/lib/utils";

type FilterField = "q" | "category" | "tag";

function isPlainClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function DirectoryFrame({
  kind,
  search,
  filters,
  children,
}: {
  kind: WritingKind;
  search?: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  if (kind === "thoughts") {
    return (
      <PageFrame>
        <header className="mb-12 sm:mb-14">
          <PageTitle>Thoughts</PageTitle>
        </header>
        {children}
      </PageFrame>
    );
  }
  return (
    <PageFrame>
      <header className="mb-6 flex flex-col gap-6 md:mb-8 md:flex-row md:items-end md:justify-between">
        <PageTitle>Notes</PageTitle>
        <div className="w-full md:w-72">{search}</div>
      </header>
      <div className="grid gap-6 md:grid-cols-[10.5rem_minmax(0,1fr)] md:gap-8">
        <aside className="min-w-0">{filters}</aside>
        <div className="min-w-0">{children}</div>
      </div>
    </PageFrame>
  );
}

export function DirectoryActiveFilters({
  query,
  onClear,
}: {
  query: DirectoryQuery;
  onClear: (field?: FilterField) => void;
}) {
  const tokens: {
    field: FilterField;
    label: string;
    value: string;
    removeLabel: string;
  }[] = [];
  if (query.q) {
    tokens.push({
      field: "q",
      label: "Search",
      value: query.q,
      removeLabel: "Remove search",
    });
  }
  if (query.category) {
    tokens.push({
      field: "category",
      label: "Category",
      value: query.category,
      removeLabel: `Remove category ${query.category}`,
    });
  }
  if (query.tag) {
    tokens.push({
      field: "tag",
      label: "Tag",
      value: query.tag,
      removeLabel: `Remove tag ${query.tag}`,
    });
  }
  if (!tokens.length) return null;

  return (
    <div
      role="group"
      aria-label="Active filters"
      className="mb-5 flex flex-wrap items-center gap-1.5 text-footnote"
      lang="en"
    >
      {/* VIS-02/04/05, TYPE-01, A11Y-01: Linear-style segmented Key | Value | × tokens */}
      {tokens.map(({ field, label, value, removeLabel }) => (
        <span
          key={field}
          className="inline-flex min-h-8 max-w-full items-stretch rounded-md border bg-card"
        >
          <span className="inline-flex shrink-0 items-center rounded-l-sm border-r bg-muted px-2 font-mono text-caption text-muted-foreground">
            {label}
          </span>
          <span className="inline-flex min-w-0 items-center px-2 font-medium break-all text-foreground">
            {value}
          </span>
          <button
            type="button"
            onClick={() => onClear(field)}
            aria-label={removeLabel}
            className="inline-flex w-8 shrink-0 items-center justify-center rounded-r-sm border-l text-muted-foreground transition-colors hover:bg-accent/10 hover:text-accent"
          >
            <X className="size-3.5" strokeWidth={1.5} aria-hidden />
          </button>
        </span>
      ))}
      {tokens.length >= 2 && (
        <>
          <span
            aria-hidden="true"
            className="mx-0.5 h-3.5 w-px shrink-0 bg-border"
          />
          <button
            type="button"
            onClick={() => onClear()}
            className="inline-flex min-h-8 items-center rounded-md px-2 text-footnote text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Clear
          </button>
        </>
      )}
    </div>
  );
}

export function DirectoryPagination({
  kind,
  page,
  disabled = false,
  onPage,
}: {
  kind: WritingKind;
  page: DirectoryPage;
  disabled?: boolean;
  onPage?: (page: number) => void;
}) {
  if (page.pageCount < 2) return null;
  const current = page.query.page;
  const pages = Array.from({ length: page.pageCount }, (_, i) => i + 1).filter(
    (number) =>
      page.pageCount <= 7 ||
      number === 1 ||
      number === page.pageCount ||
      Math.abs(number - current) <= 1,
  );
  const controls: {
    key: string;
    label: ReactNode;
    target: number;
    current?: boolean;
    disabled?: boolean;
    gap?: boolean;
  }[] = [
    {
      key: "previous",
      label: "Previous",
      target: current - 1,
      disabled: current === 1,
    },
  ];
  for (const [index, number] of pages.entries()) {
    if (index > 0 && number - pages[index - 1] > 1)
      controls.push({
        key: `gap-${number}`,
        label: "…",
        target: number,
        gap: true,
      });
    controls.push({
      key: String(number),
      label: number,
      target: number,
      current: current === number,
    });
  }
  controls.push({
    key: "next",
    label: "Next",
    target: current + 1,
    disabled: current === page.pageCount,
  });
  return (
    <nav
      aria-label={`${kind === "notes" ? "Notes" : "Thoughts"} pages`}
      className={cn("pt-4", kind === "notes" ? "mt-7 border-t" : "mt-12")}
      lang="en"
    >
      <ul className="flex flex-wrap items-center justify-between gap-0.5 min-[380px]:gap-1 sm:justify-end">
        {controls.map((control) => {
          const className = cn(
            "inline-flex min-h-11 min-w-7 items-center justify-center rounded-md px-1.5 text-footnote tabular-nums min-[380px]:min-w-8 min-[380px]:px-2 sm:min-h-9",
            control.current && "bg-foreground font-medium text-background",
            !control.current && "text-muted-foreground",
            !(disabled || control.disabled || control.gap) &&
              !control.current &&
              "hover:bg-muted hover:text-foreground",
          );
          return (
            <li key={control.key}>
              {control.gap ? (
                <span
                  aria-hidden="true"
                  className={cn(className, "opacity-50")}
                >
                  {control.label}
                </span>
              ) : disabled || control.disabled ? (
                <span
                  className={cn(className, "opacity-50")}
                  aria-disabled="true"
                  aria-current={control.current ? "page" : undefined}
                >
                  {control.label}
                </span>
              ) : (
                <a
                  href={directoryHref(kind, {
                    ...page.query,
                    page: control.target,
                  })}
                  aria-label={
                    typeof control.label === "number"
                      ? `Page ${control.target}`
                      : undefined
                  }
                  aria-current={control.current ? "page" : undefined}
                  className={className}
                  onClick={
                    onPage
                      ? (event) => {
                          if (isPlainClick(event)) {
                            event.preventDefault();
                            if (!control.current) onPage(control.target);
                          }
                        }
                      : undefined
                  }
                >
                  {control.label}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
