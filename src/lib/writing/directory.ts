import { normalizeCategory, normalizeTag } from "./taxonomy";
import type { ArticleSummary, WritingKind } from "./types";

export type DirectoryQuery = {
  q: string;
  category?: string;
  tag?: string;
  page: number;
};

export type DirectoryFacet = {
  value: string;
  count: number;
};

export type DirectoryFacets = {
  categoryTotal: number;
  tagTotal: number;
  categories: DirectoryFacet[];
  tags: DirectoryFacet[];
};

export type DirectoryPage = {
  query: DirectoryQuery;
  items: readonly ArticleSummary[];
  total: number;
  pageCount: number;
  order: "date" | "relevance";
};

export const DIRECTORY_PAGE_SIZE = 10;

function normalizedQuery(query: DirectoryQuery): DirectoryQuery {
  const category = query.category ? normalizeCategory(query.category) : "";
  const tag = query.tag ? normalizeTag(query.tag) : "";
  return {
    q: query.q.trim(),
    ...(category ? { category } : {}),
    ...(tag ? { tag } : {}),
    page: Number.isSafeInteger(query.page) && query.page > 0 ? query.page : 1,
  };
}

function queryForKind(
  kind: WritingKind,
  query: DirectoryQuery,
): DirectoryQuery {
  const normalized = normalizedQuery(query);
  return kind === "thoughts" ? { q: "", page: normalized.page } : normalized;
}

function catalogValueIndex(
  articles: readonly ArticleSummary[],
  kind: WritingKind,
  field: "categories" | "tags",
): Map<string, string> {
  const byLower = new Map<string, string>();
  for (const article of articles) {
    if (article.kind !== kind) continue;
    for (const value of article[field]) {
      const lower = value.toLowerCase();
      if (!byLower.has(lower)) byLower.set(lower, value);
    }
  }
  return byLower;
}

/**
 * Normalizes a directory query and resolves case-insensitive matches against
 * existing catalog metadata so even categories outside the static alias table
 * resolve cleanly to their canonical spelling.
 */
export function resolveDirectoryQuery(
  kind: WritingKind,
  query: DirectoryQuery,
  articles: readonly ArticleSummary[],
): DirectoryQuery {
  const normalized = queryForKind(kind, query);
  if (kind === "thoughts") return normalized;
  let { category, tag } = normalized;
  if (category) {
    const knownCategories = catalogValueIndex(articles, kind, "categories");
    category = knownCategories.get(category.toLowerCase()) ?? category;
  }
  if (tag) {
    const knownTags = catalogValueIndex(articles, kind, "tags");
    tag = knownTags.get(tag.toLowerCase()) ?? tag;
  }
  return {
    q: normalized.q,
    ...(category ? { category } : {}),
    ...(tag ? { tag } : {}),
    page: normalized.page,
  };
}

export function readDirectoryQuery(
  kind: WritingKind,
  params: Pick<URLSearchParams, "get">,
): DirectoryQuery {
  const page = params.get("page") ?? "1";
  return queryForKind(kind, {
    q: params.get("q") ?? "",
    category: params.get("category") ?? undefined,
    tag: params.get("tag") ?? undefined,
    page: /^\d+$/.test(page) ? Number(page) : 1,
  });
}

export function directoryHref(
  kind: WritingKind,
  query: DirectoryQuery,
): string {
  const normalized = queryForKind(kind, query);
  const params = new URLSearchParams();
  if (normalized.q) params.set("q", normalized.q);
  if (normalized.category) params.set("category", normalized.category);
  if (normalized.tag) params.set("tag", normalized.tag);
  if (normalized.page > 1) params.set("page", String(normalized.page));
  const search = params.toString();
  return `/${kind}${search ? `?${search}` : ""}`;
}

export function paginateDirectory<T>(
  items: readonly T[],
  query: DirectoryQuery,
): {
  query: DirectoryQuery;
  items: readonly T[];
  total: number;
  pageCount: number;
} {
  const normalized = normalizedQuery(query);
  const total = items.length;
  const pageCount = Math.ceil(total / DIRECTORY_PAGE_SIZE);
  const page = Math.min(normalized.page, Math.max(pageCount, 1));
  const start = (page - 1) * DIRECTORY_PAGE_SIZE;
  return {
    query: { ...normalized, page },
    items: items.slice(start, start + DIRECTORY_PAGE_SIZE),
    total,
    pageCount,
  };
}

export function browseDirectory(
  articles: readonly ArticleSummary[],
  kind: WritingKind,
  query: DirectoryQuery,
): DirectoryPage {
  const normalized = resolveDirectoryQuery(kind, query, articles);
  if (normalized.q)
    throw new Error("Keyword searches require the directory search module");

  const matches = articles
    .filter(
      (article) =>
        article.kind === kind &&
        (!normalized.category ||
          article.categories.includes(normalized.category)) &&
        (!normalized.tag || article.tags.includes(normalized.tag)),
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id, "en"),
    );
  return { ...paginateDirectory(matches, normalized), order: "date" };
}

function sortFacets(entries: DirectoryFacet[]): DirectoryFacet[] {
  return entries.sort(
    (a, b) => b.count - a.count || a.value.localeCompare(b.value, "en"),
  );
}

function finalizeFacetGroup(
  counts: ReadonlyMap<string, number>,
  knownValues: ReadonlySet<string>,
  activeValue?: string,
): DirectoryFacet[] {
  const result: DirectoryFacet[] = [];
  for (const [value, count] of counts) {
    if (count > 0) result.push({ value, count });
  }
  if (
    activeValue &&
    knownValues.has(activeValue) &&
    !result.some((item) => item.value === activeValue)
  ) {
    result.push({ value: activeValue, count: 0 });
  }
  return sortFacets(result);
}

export function buildDirectoryFacets(
  articles: readonly ArticleSummary[],
  kind: WritingKind,
  query: DirectoryQuery,
  counts: {
    categoryTotal: number;
    tagTotal: number;
    categoryCounts:
      ReadonlyMap<string, number> | Readonly<Record<string, number>>;
    tagCounts: ReadonlyMap<string, number> | Readonly<Record<string, number>>;
  },
): DirectoryFacets {
  const resolved = resolveDirectoryQuery(kind, query, articles);
  const knownCategories = new Set(
    catalogValueIndex(articles, kind, "categories").values(),
  );
  const knownTags = new Set(catalogValueIndex(articles, kind, "tags").values());
  const toMap = (
    input: ReadonlyMap<string, number> | Readonly<Record<string, number>>,
  ) =>
    input instanceof Map
      ? input
      : new Map<string, number>(Object.entries(input));

  return {
    categoryTotal: counts.categoryTotal,
    tagTotal: counts.tagTotal,
    categories: finalizeFacetGroup(
      toMap(counts.categoryCounts),
      knownCategories,
      resolved.category,
    ),
    tags: finalizeFacetGroup(toMap(counts.tagCounts), knownTags, resolved.tag),
  };
}

export function directoryFacets(
  articles: readonly ArticleSummary[],
  kind: WritingKind,
  query: DirectoryQuery = { q: "", page: 1 },
): DirectoryFacets {
  const resolved = resolveDirectoryQuery(kind, query, articles);
  const scoped = articles.filter((article) => article.kind === kind);
  const categoryPool = resolved.tag
    ? scoped.filter((article) => article.tags.includes(resolved.tag!))
    : scoped;
  const tagPool = resolved.category
    ? scoped.filter((article) =>
        article.categories.includes(resolved.category!),
      )
    : scoped;

  const categoryCounts = new Map<string, number>();
  for (const article of categoryPool) {
    for (const category of new Set(article.categories))
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }

  const tagCounts = new Map<string, number>();
  for (const article of tagPool) {
    for (const tag of new Set(article.tags))
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }

  return buildDirectoryFacets(articles, kind, resolved, {
    categoryTotal: categoryPool.length,
    tagTotal: tagPool.length,
    categoryCounts,
    tagCounts,
  });
}
