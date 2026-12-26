"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  ArticleDirectory,
  ArticleDirectorySkeleton,
} from "@/components/writing/article-directory";
import {
  DirectoryActiveFilters,
  DirectoryFilters,
  DirectoryFrame,
  DirectoryPagination,
  DirectorySearch,
} from "@/components/writing/directory-controls";
import {
  browseDirectory,
  directoryFacets,
  directoryHref,
  readDirectoryQuery,
  resolveDirectoryQuery,
  type DirectoryFacets,
  type DirectoryPage,
  type DirectoryQuery,
} from "@/lib/writing/directory";
import { articleAnchor } from "@/lib/writing/reading-location";
import { searchDirectory } from "@/lib/writing/search.client";
import type { ArticleSummary, WritingKind } from "@/lib/writing/types";

type SearchResult =
  | { key: string; page: DirectoryPage; facets: DirectoryFacets }
  | { key: string; error: true };
type FilterChange = { field: "category" | "tag"; value?: string };

export function DirectoryClient({
  kind,
  articles,
}: {
  kind: WritingKind;
  articles: readonly ArticleSummary[];
}) {
  const params = useSearchParams();
  const location = params.toString();
  const query = useMemo(
    () =>
      resolveDirectoryQuery(
        kind,
        readDirectoryQuery(kind, new URLSearchParams(location)),
        articles,
      ),
    [articles, kind, location],
  );
  const browseFacets = useMemo(
    () => directoryFacets(articles, kind, query),
    [articles, kind, query],
  );
  const browse = useMemo(
    () => (query.q ? null : browseDirectory(articles, kind, query)),
    [articles, kind, query],
  );
  // Internal page normalization must not discard an unfinished search draft.
  const inputLocation = directoryHref(kind, { ...query, page: 1 });
  const [editing, setEditing] = useState({
    location: inputLocation,
    text: query.q,
  });
  const draft = editing.location === inputLocation ? editing.text : query.q;
  const [navigation, setNavigation] = useState(0);
  const [result, setResult] = useState<SearchResult | null>(null);
  const requestKey = directoryHref(kind, query);
  const current = result?.key === requestKey ? result : null;
  const page = browse ?? (current && "page" in current ? current.page : null);
  const facets = query.q
    ? current && "facets" in current
      ? current.facets
      : result && "facets" in result && result.page.query.q === query.q
        ? result.facets
        : browseFacets
    : browseFacets;
  const failed = !!query.q && !!current && "error" in current;
  const pending = !page && !failed;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const generation = useRef(0);
  const composing = useRef(false);
  const queuedFilter = useRef<FilterChange | null>(null);
  const restore = useRef<string | null>(null);
  const pageTop = useRef(false);
  const resultsElement = useRef<HTMLDivElement>(null);

  function readLocationQuery() {
    return resolveDirectoryQuery(
      kind,
      readDirectoryQuery(kind, new URLSearchParams(window.location.search)),
      articles,
    );
  }

  function cancelInput() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function commit(next: DirectoryQuery, mode: "push" | "replace") {
    cancelInput();
    if (window.location.pathname !== `/${kind}`) return;
    queuedFilter.current = null;
    restore.current = null;
    const resolved = resolveDirectoryQuery(kind, next, articles);
    const href = directoryHref(kind, resolved);
    const nextLocation = directoryHref(kind, { ...resolved, page: 1 });
    setEditing({ location: nextLocation, text: resolved.q });
    if (`${window.location.pathname}${window.location.search}` !== href) {
      generation.current += 1;
      window.history[mode === "push" ? "pushState" : "replaceState"](
        null,
        "",
        href,
      );
    } else if (window.location.hash) {
      window.history.replaceState(null, "", href);
    }
  }

  function submitText(text: string) {
    const latest = readLocationQuery();
    commit({ ...latest, q: text, page: 1 }, "replace");
  }

  function clearSearch() {
    composing.current = false;
    commit({ ...readLocationQuery(), q: "", page: 1 }, "push");
  }

  function schedule(text: string) {
    cancelInput();
    if (!composing.current) {
      const expectedLocation = inputLocation;
      timer.current = setTimeout(() => {
        const latest = readLocationQuery();
        if (directoryHref(kind, { ...latest, page: 1 }) === expectedLocation)
          submitText(text);
      }, 300);
    }
  }

  function selectFilter(field: "category" | "tag", value?: string) {
    cancelInput();
    if (composing.current) {
      queuedFilter.current = { field, value };
      return;
    }
    const latest = readLocationQuery();
    commit({ ...latest, q: draft, [field]: value, page: 1 }, "push");
  }

  useEffect(() => {
    function navigate() {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      queuedFilter.current = null;
      composing.current = false;
      pageTop.current = false;
      generation.current += 1;
      const next = resolveDirectoryQuery(
        kind,
        readDirectoryQuery(kind, new URLSearchParams(window.location.search)),
        articles,
      );
      setEditing({
        location: directoryHref(kind, { ...next, page: 1 }),
        text: next.q,
      });
      setNavigation((value) => value + 1);
    }
    window.addEventListener("popstate", navigate);
    return () => {
      window.removeEventListener("popstate", navigate);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [articles, kind]);

  useEffect(() => {
    restore.current = window.location.hash.slice(1) || null;
    function cancelRestore() {
      restore.current = null;
      pageTop.current = false;
    }
    window.addEventListener("wheel", cancelRestore, { passive: true });
    window.addEventListener("touchstart", cancelRestore, { passive: true });
    window.addEventListener("pointerdown", cancelRestore);
    window.addEventListener("keydown", cancelRestore);
    return () => {
      window.removeEventListener("wheel", cancelRestore);
      window.removeEventListener("touchstart", cancelRestore);
      window.removeEventListener("pointerdown", cancelRestore);
      window.removeEventListener("keydown", cancelRestore);
    };
  }, [kind, navigation]);

  useEffect(() => {
    const activeGeneration = ++generation.current;
    let active = true;
    const isCurrent = () =>
      active &&
      generation.current === activeGeneration &&
      window.location.pathname === `/${kind}` &&
      directoryHref(
        kind,
        resolveDirectoryQuery(
          kind,
          readDirectoryQuery(kind, new URLSearchParams(window.location.search)),
          articles,
        ),
      ) === requestKey;
    function canonicalize(next: DirectoryPage) {
      if (!isCurrent()) return;
      const href = directoryHref(kind, next.query);
      if (`${window.location.pathname}${window.location.search}` !== href) {
        window.history.replaceState(null, "", `${href}${window.location.hash}`);
      }
    }
    if (browse) canonicalize(browse);
    else if (current) {
      if ("page" in current) canonicalize(current.page);
    } else {
      searchDirectory(articles, kind, query)
        .then((next) => {
          if (!isCurrent()) return;
          setResult({
            key: directoryHref(kind, next.page.query),
            page: next.page,
            facets: next.facets,
          });
          canonicalize(next.page);
        })
        .catch(() => {
          if (isCurrent()) setResult({ key: requestKey, error: true });
        });
    }
    return () => {
      active = false;
    };
  }, [articles, browse, current, kind, navigation, query, requestKey]);

  useEffect(() => {
    if (!page) return;
    const activeGeneration = generation.current;
    const frame = requestAnimationFrame(() => {
      if (activeGeneration !== generation.current) return;
      const anchor = restore.current;
      if (
        anchor &&
        page.items.some((article) => articleAnchor(article.id) === anchor)
      ) {
        const element = document.getElementById(anchor);
        if (element) {
          element
            .querySelector<HTMLAnchorElement>("a")
            ?.focus({ preventScroll: true });
          element.scrollIntoView({ block: "center", behavior: "instant" });
          restore.current = null;
        }
      } else if (pageTop.current) {
        // A11Y-01, VIS-05: keep keyboard focus with the newly visible results.
        resultsElement.current
          ?.querySelector<HTMLAnchorElement>("article a")
          ?.focus({ preventScroll: true });
        resultsElement.current?.scrollIntoView({
          block: "start",
          behavior: "instant",
        });
        pageTop.current = false;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [page, navigation]);

  return (
    <DirectoryFrame
      kind={kind}
      filters={
        <DirectoryFilters
          kind={kind}
          query={query}
          facets={facets}
          onSelect={selectFilter}
        />
      }
      search={
        <DirectorySearch
          kind={kind}
          value={draft}
          onChange={(event) => {
            const text = event.target.value;
            setEditing({ location: inputLocation, text });
            schedule(text);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!composing.current) submitText(draft);
          }}
          onClear={clearSearch}
          onCompositionStart={() => {
            composing.current = true;
            cancelInput();
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            const text = event.currentTarget.value;
            setEditing({ location: inputLocation, text });
            const filter = queuedFilter.current;
            if (filter)
              commit(
                {
                  ...readLocationQuery(),
                  q: text,
                  [filter.field]: filter.value,
                  page: 1,
                },
                "push",
              );
            else schedule(text);
          }}
        />
      }
    >
      {kind === "notes" && (
        <DirectoryActiveFilters
          query={query}
          onClear={(field) => {
            if (field === "q") {
              clearSearch();
            } else if (field) {
              selectFilter(field);
            } else {
              composing.current = false;
              commit({ q: "", page: 1 }, "push");
            }
          }}
        />
      )}
      <div ref={resultsElement} className="scroll-mt-8" aria-busy={pending}>
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {pending
            ? "Searching…"
            : failed
              ? "Search unavailable"
              : `${page?.total ?? 0} ${page?.total === 1 ? kind.slice(0, -1) : kind}${query.q ? " matching search" : ""}`}
        </p>
        {failed ? (
          <div role="alert" className="rounded-panel border p-6">
            <h2 className="text-heading font-medium">Search couldn’t load</h2>
            <p className="mt-2 text-body text-muted-foreground">
              Refresh the page to load the search index again.
            </p>
            <Button
              onClick={() => window.location.reload()}
              className="mt-4 h-11"
            >
              Refresh page
            </Button>
          </div>
        ) : page ? (
          <>
            <ArticleDirectory kind={kind} page={page} />
            <DirectoryPagination
              kind={kind}
              page={page}
              disabled={draft.trim() !== query.q}
              onPage={(number) => {
                pageTop.current = true;
                commit({ ...page.query, page: number }, "push");
              }}
            />
          </>
        ) : (
          <ArticleDirectorySkeleton />
        )}
      </div>
    </DirectoryFrame>
  );
}
