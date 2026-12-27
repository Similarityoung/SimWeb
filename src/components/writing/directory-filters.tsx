"use client";

import { useState, type MouseEvent } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  directoryHref,
  type DirectoryFacet,
  type DirectoryFacets,
  type DirectoryQuery,
} from "@/lib/writing/directory";
import type { WritingKind } from "@/lib/writing/types";
import { cn } from "@/lib/utils";
import { FilterActivePill } from "./filter-active-pill";

type FilterField = "category" | "tag";

export const FACET_COLLAPSE_THRESHOLD = 10;
export const FACET_PREVIEW_COUNT = 8;
// VIS-07: shared layoutId capsule is reserved for short filter lists.
export const FILTER_PILL_MAX_ITEMS = 12;

function isPlainClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function visibleFacetSlice(
  values: readonly DirectoryFacet[],
  activeValue: string | undefined,
  expanded: boolean,
): { visible: readonly DirectoryFacet[]; hiddenCount: number } {
  if (expanded || values.length <= FACET_COLLAPSE_THRESHOLD) {
    return { visible: values, hiddenCount: 0 };
  }
  const preview = values.slice(0, FACET_PREVIEW_COUNT);
  if (activeValue && !preview.some(({ value }) => value === activeValue)) {
    const active = values.find(({ value }) => value === activeValue);
    if (active) preview.push(active);
  }
  return { visible: preview, hiddenCount: values.length - preview.length };
}

export function DirectoryFilters({
  kind,
  query,
  facets,
  onSelect,
}: {
  kind: WritingKind;
  query: DirectoryQuery;
  facets: DirectoryFacets;
  onSelect?: (field: FilterField, value?: string) => void;
}) {
  const [expanded, setExpanded] = useState<Record<FilterField, boolean>>({
    category: false,
    tag: false,
  });

  const groups = [
    {
      field: "category" as const,
      title: "Categories",
      total: facets.categoryTotal,
      values: facets.categories,
    },
    {
      field: "tag" as const,
      title: "Tags",
      total: facets.tagTotal,
      values: facets.tags,
    },
  ];

  return (
    <div lang="en">
      <div className="grid grid-cols-2 gap-3 md:hidden">
        {groups.map(({ field, title, total, values }) => (
          <div key={field} className="min-w-0">
            <label
              htmlFor={`${kind}-${field}`}
              className="mb-2 block text-footnote text-muted-foreground"
            >
              {title}
            </label>
            <Select
              value={
                query[field] === undefined ? "all" : `value:${query[field]}`
              }
              disabled={!onSelect}
              onValueChange={
                onSelect
                  ? (value) =>
                      onSelect(
                        field,
                        value === "all" ? undefined : value.slice(6),
                      )
                  : undefined
              }
            >
              <SelectTrigger id={`${kind}-${field}`} aria-label={title}>
                <SelectValue>{query[field] ?? "All"}</SelectValue>
              </SelectTrigger>
              {/* INT-04: unrecognized filter values can be wider than the viewport. */}
              <SelectContent className="max-w-[var(--radix-select-content-available-width)] min-w-56 [overflow-wrap:anywhere]">
                <SelectItem value="all" textValue="All">
                  <span className="flex items-center justify-between gap-4">
                    <span>All</span>{" "}
                    <span className="font-mono text-caption tabular-nums text-muted-foreground">
                      {total}
                    </span>
                  </span>
                </SelectItem>
                {query[field] &&
                  !values.some(({ value }) => value === query[field]) && (
                    <SelectItem
                      value={`value:${query[field]}`}
                      textValue={query[field]}
                    >
                      {query[field]} (0)
                    </SelectItem>
                  )}
                {values.map(({ value, count }) => (
                  <SelectItem
                    key={value}
                    value={`value:${value}`}
                    textValue={value}
                  >
                    <span className="flex items-center justify-between gap-4">
                      <span>{value}</span>{" "}
                      <span className="font-mono text-caption tabular-nums text-muted-foreground">
                        {count}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <div className="hidden space-y-6 md:block">
        {groups.map(({ field, title, total, values }) => {
          const isExpanded = expanded[field];
          const { visible, hiddenCount } = visibleFacetSlice(
            values,
            query[field],
            isExpanded,
          );
          const items: { value?: string; count: number }[] = [
            { value: undefined, count: total },
            ...visible,
          ];
          const useSlidingPill = items.length <= FILTER_PILL_MAX_ITEMS;
          const canToggleOverflow = values.length > FACET_COLLAPSE_THRESHOLD;

          return (
            <nav key={field} aria-label={title}>
              <h2 className="mb-2 px-2 text-footnote text-muted-foreground">
                {title}
              </h2>
              <ul>
                {items.map(({ value, count }) => {
                  const isActive = query[field] === value;
                  const nextValue =
                    value !== undefined && isActive ? undefined : value;
                  return (
                    <li
                      key={value === undefined ? "all" : `value-${value}`}
                      className="relative isolate"
                    >
                      {isActive && useSlidingPill && (
                        <FilterActivePill
                          layoutId={`${kind}-${field}-active`}
                        />
                      )}
                      <a
                        href={directoryHref(kind, {
                          ...query,
                          [field]: nextValue,
                          page: 1,
                        })}
                        aria-current={isActive ? "true" : undefined}
                        onClick={
                          onSelect
                            ? (event) => {
                                if (isPlainClick(event)) {
                                  event.preventDefault();
                                  onSelect(field, nextValue);
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          "relative flex min-h-8 items-center justify-between gap-3 rounded-md px-2 py-1.5 text-footnote transition-colors hover:bg-muted hover:text-foreground",
                          isActive
                            ? cn(
                                "font-medium text-accent",
                                !useSlidingPill && "bg-muted",
                              )
                            : "text-muted-foreground",
                        )}
                      >
                        <span className="min-w-0 break-words">
                          {value ?? "All"}
                        </span>
                        <span className="shrink-0 font-mono text-caption tabular-nums text-muted-foreground">
                          {count}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              {canToggleOverflow && (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpanded((prev) => ({
                      ...prev,
                      [field]: !prev[field],
                    }))
                  }
                  className="mt-1 w-full rounded-md px-2 py-1.5 text-left text-caption text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {isExpanded ? "Show less" : `Show ${hiddenCount} more`}
                </button>
              )}
              {values.length === 0 && !query[field] && (
                <p className="mt-1.5 px-2 text-caption text-muted-foreground">
                  No {title.toLowerCase()} in this view
                </p>
              )}
              {query[field] &&
                !values.some(({ value }) => value === query[field]) && (
                  <p className="mt-2 px-2 text-footnote text-muted-foreground [overflow-wrap:anywhere]">
                    No articles in “{query[field]}”. Select All to clear it.
                  </p>
                )}
            </nav>
          );
        })}
      </div>
    </div>
  );
}
