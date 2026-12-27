import {
  buildDirectoryFacets,
  paginateDirectory,
  resolveDirectoryQuery,
  type DirectoryFacets,
  type DirectoryPage,
  type DirectoryQuery,
} from "./directory";
import type { ArticleSummary, WritingKind } from "./types";

type SearchHandle = {
  data(): Promise<{ url: string; meta: Record<string, string> }>;
};

type PagefindSearchResponse = {
  results: readonly SearchHandle[];
  filters?: Record<string, Record<string, number>>;
};

type PagefindSearch = {
  filters(): Promise<Record<string, Record<string, number>>>;
  search(
    query: string,
    options: { filters: Record<string, string> },
  ): Promise<PagefindSearchResponse>;
};

export type DirectorySearchResult = {
  page: DirectoryPage;
  facets: DirectoryFacets;
};

let loading: Promise<PagefindSearch> | undefined;

function loadPagefind(): Promise<PagefindSearch> {
  if (!loading) {
    const modulePath = "/pagefind/pagefind.js";
    loading = import(/* webpackIgnore: true */ modulePath)
      .then(async (pagefind: PagefindSearch) => {
        await pagefind.filters();
        return pagefind;
      })
      .catch((error) => {
        loading = undefined;
        throw error;
      });
  }
  return loading;
}

export async function searchDirectory(
  articles: readonly ArticleSummary[],
  kind: WritingKind,
  query: DirectoryQuery,
  index?: Pick<PagefindSearch, "search">,
): Promise<DirectorySearchResult> {
  const resolved = resolveDirectoryQuery(kind, query, articles);
  const pagefind = index ?? (await loadPagefind());
  const mainFilters: Record<string, string> = { kind };
  if (resolved.category) mainFilters.category = resolved.category;
  if (resolved.tag) mainFilters.tag = resolved.tag;

  const mainPromise = pagefind.search(resolved.q, { filters: mainFilters });
  const categoryPromise = resolved.category
    ? pagefind.search(resolved.q, {
        filters: { kind, ...(resolved.tag ? { tag: resolved.tag } : {}) },
      })
    : mainPromise;
  const tagPromise = resolved.tag
    ? pagefind.search(resolved.q, {
        filters: {
          kind,
          ...(resolved.category ? { category: resolved.category } : {}),
        },
      })
    : mainPromise;

  // Check the entire kind so a selected filter cannot hide another facet's matches.
  const [main, category, tag, wholeWord] = await Promise.all([
    mainPromise,
    categoryPromise,
    tagPromise,
    /^[A-Za-z]{10,}$/.test(resolved.q)
      ? pagefind.search(`"${resolved.q}"`, { filters: { kind } })
      : undefined,
  ]);
  const [mainSearch, categorySearch, tagSearch] =
    wholeWord?.results.length === 0
      ? [wholeWord, wholeWord, wholeWord]
      : [main, category, tag];
  const page = paginateDirectory(mainSearch.results, resolved);
  const catalog = new Map(articles.map((article) => [article.id, article]));
  const items = await Promise.all(
    page.items.map(async (handle) => {
      const data = await handle.data();
      const article = catalog.get(data.meta.articleId);
      if (!article || article.kind !== kind || data.url !== article.href) {
        throw new Error(
          "The search index does not match the article catalog. Refresh the page.",
        );
      }
      return article;
    }),
  );
  const facets = buildDirectoryFacets(articles, kind, resolved, {
    categoryTotal: categorySearch.results.length,
    tagTotal: tagSearch.results.length,
    categoryCounts: categorySearch.filters?.category ?? {},
    tagCounts: tagSearch.filters?.tag ?? {},
  });
  return { page: { ...page, items, order: "relevance" }, facets };
}
