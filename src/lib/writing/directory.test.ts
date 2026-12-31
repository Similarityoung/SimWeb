import assert from "node:assert/strict";
import { test } from "node:test";
import {
  browseDirectory,
  buildDirectoryFacets,
  directoryFacets,
  directoryHref,
  paginateDirectory,
  readDirectoryQuery,
  resolveDirectoryQuery,
  type DirectoryQuery,
} from "./directory";
import { searchDirectory } from "./search.client";
import type { ArticleSummary } from "./types";

function article(
  id: string,
  fields: Partial<ArticleSummary> = {},
): ArticleSummary {
  return {
    id,
    aiIndex: false,
    slug: id,
    kind: "notes",
    title: id,
    summary: "An article summary",
    date: "2026-09-01T00:00:00.000Z",
    categories: [],
    tags: [],
    href: `/notes/${id}`,
    ...fields,
  };
}

const all: DirectoryQuery = { q: "", page: 1 };

test("only a single normalized ASCII word of ten or more letters gets one kind-wide check", async () => {
  for (const q of [
    "SnapshotH",
    '"SnapshotHolder"',
    "SnapshotHolder 路由",
    "SnapshotHolder中文",
    "SnapshotHolder cache",
    "SnapshotHolder2",
    "SnapshotHolder.Load",
  ]) {
    const terms: string[] = [];
    await searchDirectory(
      [],
      "notes",
      { ...all, q },
      {
        async search(term) {
          terms.push(term);
          return { results: [] };
        },
      },
    );
    assert.deepEqual(terms, [q]);
  }

  const calls: [string, Record<string, string>][] = [];
  const { page } = await searchDirectory(
    [],
    "notes",
    { q: "  SnapshotHo  ", category: "front", tag: "MCP", page: 999 },
    {
      async search(term, { filters }) {
        calls.push([term, filters]);
        return { results: [] };
      },
    },
  );
  assert.deepEqual(
    calls.filter(([term]) => term !== "SnapshotHo"),
    [['"SnapshotHo"', { kind: "notes" }]],
  );
  assert.deepEqual(page.query, {
    q: "SnapshotHo",
    category: "Frontend",
    tag: "mcp",
    page: 1,
  });
});

test("a failed whole-word check rejects the directory search", async () => {
  await assert.rejects(
    searchDirectory(
      [],
      "notes",
      { ...all, q: "SnapshotHolder" },
      {
        async search(term) {
          if (term === '"SnapshotHolder"') throw new Error("Check failed");
          return { results: [] };
        },
      },
    ),
    /Check failed/,
  );
});

test("Thoughts only accepts page and browses all articles in date order", () => {
  const query = { q: "missing", category: "Other", tag: "unknown", page: 2 };
  const entries = Array.from({ length: 23 }, (_, index) =>
    article(`thought-${String(index).padStart(2, "0")}`, { kind: "thoughts" }),
  );
  assert.deepEqual(
    readDirectoryQuery(
      "thoughts",
      new URLSearchParams("q=missing&category=Other&tag=unknown&page=2"),
    ),
    { q: "", page: 2 },
  );
  assert.equal(directoryHref("thoughts", query), "/thoughts?page=2");
  const result = browseDirectory(entries, "thoughts", query);
  assert.deepEqual(result.query, { q: "", page: 2 });
  assert.deepEqual(result.items, entries.slice(10, 20));
  assert.equal(result.total, 23);
  assert.equal(result.order, "date");
});

test("directory URLs normalize whitespace, casing, aliases, and omit defaults", () => {
  const query = {
    q: "  RPC 请求  ",
    category: "Distributed Systems",
    tag: "上下文 / rag",
    page: 2,
  };
  const href = directoryHref("notes", query);
  assert.deepEqual(
    readDirectoryQuery(
      "notes",
      new URL(href, "https://example.test").searchParams,
    ),
    { ...query, q: "RPC 请求" },
  );
  assert.equal(directoryHref("thoughts", all), "/thoughts");
  assert.equal(
    directoryHref("notes", { q: "  ", category: "   ", tag: "", page: 0 }),
    "/notes",
  );
  assert.deepEqual(
    readDirectoryQuery(
      "notes",
      new URLSearchParams("category=+Agent+&tag=MCP"),
    ),
    { q: "", category: "Agent", tag: "mcp", page: 1 },
  );
  assert.deepEqual(
    readDirectoryQuery(
      "notes",
      new URLSearchParams("category=Front&tag=提示词"),
    ),
    { q: "", category: "Frontend", tag: "prompt-engineering", page: 1 },
  );
  assert.deepEqual(
    readDirectoryQuery("notes", new URLSearchParams("category=MIT6.824")),
    { q: "", category: "Distributed Systems", page: 1 },
  );
});

test("URL decoding takes first values and rejects invalid page representations", () => {
  assert.deepEqual(
    readDirectoryQuery(
      "notes",
      new URLSearchParams(
        "q=first&q=second&category=Agent&category=Go&tag=rag&tag=memory&page=2&page=3&sort=date",
      ),
    ),
    { q: "first", category: "Agent", tag: "rag", page: 2 },
  );
  for (const page of [
    "",
    "0",
    "-1",
    "1.5",
    "2.0",
    "1e2",
    "Infinity",
    " 2",
    "9007199254740992",
  ]) {
    assert.equal(
      readDirectoryQuery("notes", new URLSearchParams({ page })).page,
      1,
      `invalid page ${JSON.stringify(page)}`,
    );
  }
  assert.equal(
    readDirectoryQuery("notes", new URLSearchParams({ page: "002" })).page,
    2,
  );
});

test("browsing resolves case-insensitive catalog categories and aliases before filtering", () => {
  const articles = [
    article("rust-note", { categories: ["Rust"], tags: ["mcp"] }),
    article("front-note", { categories: ["Frontend"], tags: [] }),
  ];
  assert.deepEqual(
    resolveDirectoryQuery("notes", { ...all, category: "rust" }, articles),
    { q: "", category: "Rust", page: 1 },
  );
  const rustPage = browseDirectory(articles, "notes", {
    ...all,
    category: "  rust ",
    tag: "MCP",
  });
  assert.equal(rustPage.total, 1);
  assert.equal(rustPage.items[0].id, "rust-note");
  assert.deepEqual(rustPage.query, {
    q: "",
    category: "Rust",
    tag: "mcp",
    page: 1,
  });

  const frontPage = browseDirectory(articles, "notes", {
    ...all,
    category: "Front",
  });
  assert.equal(frontPage.total, 1);
  assert.equal(frontPage.items[0].id, "front-note");
  assert.equal(frontPage.query.category, "Frontend");
});

test("browsing intersects kind, category and tag before ordering and pagination", () => {
  const articles = [
    article("go-only", { categories: ["Go"], tags: ["rag"] }),
    article("agent-only", { categories: ["Agent"], tags: ["memory"] }),
    article("agent-thought", {
      kind: "thoughts",
      categories: ["Agent"],
      tags: ["rag"],
    }),
    article("z-match", { categories: ["Agent", "Go"], tags: ["rag"] }),
    article("a-match", { categories: ["Agent"], tags: ["rag", "memory"] }),
    article("newest-match", {
      categories: ["Agent"],
      tags: ["rag"],
      date: "2026-09-02T00:00:00.000Z",
    }),
  ];
  const before = articles.map(({ id }) => id);
  const page = browseDirectory(articles, "notes", {
    ...all,
    category: "Agent",
    tag: "rag",
  });
  assert.deepEqual(
    page.items.map(({ id }) => id),
    ["newest-match", "a-match", "z-match"],
  );
  assert.equal(page.total, 3);
  assert.equal(page.order, "date");
  assert.deepEqual(
    articles.map(({ id }) => id),
    before,
  );
});

test("facets count each article once, sort by frequency, and cross-filter dynamically", () => {
  const articles = [
    article("one", { categories: ["Go", "Agent", "Go"], tags: ["rag", "rag"] }),
    article("two", { categories: ["Agent"], tags: ["memory", "rag"] }),
    article("three", { categories: ["Frontend"], tags: [] }),
    article("unclassified"),
    article("thought", {
      kind: "thoughts",
      categories: ["Other"],
      tags: ["thoughts-only"],
    }),
  ];

  // Default: sorted by count desc, then value asc
  assert.deepEqual(directoryFacets(articles, "notes"), {
    categoryTotal: 4,
    tagTotal: 4,
    categories: [
      { value: "Agent", count: 2 },
      { value: "Frontend", count: 1 },
      { value: "Go", count: 1 },
    ],
    tags: [
      { value: "rag", count: 2 },
      { value: "memory", count: 1 },
    ],
  });

  // Selecting category narrows tags and updates tagTotal, while keeping category options open
  assert.deepEqual(
    directoryFacets(articles, "notes", { ...all, category: "Go" }),
    {
      categoryTotal: 4,
      tagTotal: 1,
      categories: [
        { value: "Agent", count: 2 },
        { value: "Frontend", count: 1 },
        { value: "Go", count: 1 },
      ],
      tags: [{ value: "rag", count: 1 }],
    },
  );

  // Selecting untagged category hides 0-hit tags
  assert.deepEqual(
    directoryFacets(articles, "notes", { ...all, category: "Frontend" }),
    {
      categoryTotal: 4,
      tagTotal: 1,
      categories: [
        { value: "Agent", count: 2 },
        { value: "Frontend", count: 1 },
        { value: "Go", count: 1 },
      ],
      tags: [],
    },
  );

  // Disjoint active known combination retains both active items with count 0
  assert.deepEqual(
    directoryFacets(articles, "notes", {
      ...all,
      category: "Frontend",
      tag: "memory",
    }),
    {
      categoryTotal: 1,
      tagTotal: 1,
      categories: [
        { value: "Agent", count: 1 },
        { value: "Frontend", count: 0 },
      ],
      tags: [{ value: "memory", count: 0 }],
    },
  );

  // Shared facet builder used by Pagefind keeps active known filters and drops unknown ones
  assert.deepEqual(
    buildDirectoryFacets(
      articles,
      "notes",
      { q: "query", category: "Frontend", tag: "unknown-tag", page: 1 },
      {
        categoryTotal: 2,
        tagTotal: 1,
        categoryCounts: { Agent: 2, Frontend: 0, Go: 0 },
        tagCounts: { rag: 1, memory: 0 },
      },
    ),
    {
      categoryTotal: 2,
      tagTotal: 1,
      categories: [
        { value: "Agent", count: 2 },
        { value: "Frontend", count: 0 },
      ],
      tags: [{ value: "rag", count: 1 }],
    },
  );

  assert.equal(browseDirectory(articles, "notes", all).total, 4);
});

test("unknown metadata remains selected and produces an empty page", () => {
  const articles = [article("one", { categories: ["Agent"], tags: ["rag"] })];
  for (const filter of [{ category: "not-a-category" }, { tag: "unknown" }]) {
    const query = { ...all, ...filter, page: 12 };
    const result = browseDirectory(articles, "notes", query);
    assert.deepEqual(result, {
      query: { ...query, page: 1 },
      items: [],
      total: 0,
      pageCount: 0,
      order: "date",
    });
  }
});

test("ordinary browsing uses fixed ten-article pages and clamps overflow", () => {
  const articles = Array.from({ length: 23 }, (_, index) =>
    article(`note-${String(index + 1).padStart(2, "0")}`),
  );
  const first = browseDirectory(articles, "notes", all);
  const second = browseDirectory(articles, "notes", { ...all, page: 2 });
  const last = browseDirectory(articles, "notes", { ...all, page: 500 });
  assert.equal(first.items.length, 10);
  assert.deepEqual(
    second.items.map(({ id }) => id),
    articles.slice(10, 20).map(({ id }) => id),
  );
  assert.equal(second.total, 23);
  assert.equal(second.pageCount, 3);
  assert.deepEqual(last.items, articles.slice(20));
  assert.equal(last.query.page, 3);
});

test("search handles use the same pagination without changing relevance order", () => {
  const handles = Array.from({ length: 11 }, (_, index) => ({
    id: `rank-${11 - index}`,
  }));
  const query = { q: "  RPC  ", tag: "Go", page: 2 };
  const page = paginateDirectory(handles, query);
  assert.deepEqual(page, {
    query: { q: "RPC", tag: "go", page: 2 },
    items: [handles[10]],
    total: 11,
    pageCount: 2,
  });
  assert.equal(paginateDirectory(handles.slice(0, 10), all).pageCount, 1);
  assert.deepEqual(paginateDirectory([], { ...query, page: 12 }), {
    query: { q: "RPC", tag: "go", page: 1 },
    items: [],
    total: 0,
    pageCount: 0,
  });
});
