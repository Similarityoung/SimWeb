import assert from "node:assert/strict";
import test from "node:test";
import { rankArticles } from "./search.server";
import type { PublishedArticle } from "./catalog";

const item = (
  id: string,
  title: string,
  body: string,
  extra: { categories?: string[]; tags?: string[]; date?: string } = {},
): PublishedArticle => ({
  file: `${id}.md`,
  article: {
    id,
    slug: id,
    kind: "notes",
    title,
    summary: "A published note",
    categories: extra.categories ?? [],
    tags: extra.tags ?? [],
    date: extra.date ?? "2026-01-01T00:00:00.000Z",
    href: `/notes/${id}`,
    body,
  },
});

test("specific title matches outrank and exclude incidental body mentions", () => {
  const matches = rankArticles("What is Redis?", [
    item("other", "Storage", "Redis appears in a passing example"),
    item("redis", "Redis internals", "An overview of data structures"),
  ]);
  assert.deepEqual(
    matches.map(({ article }) => article.article.id),
    ["redis"],
  );
});

test("generic or unrelated questions do not consume a model request", () => {
  const published = [item("redis", "Redis internals", "Memory layout")];
  assert.deepEqual(rankArticles("What are your notes?", published), []);
  assert.deepEqual(rankArticles("Kafka", published), []);
});

test("a specific question includes the relevant passage and drops incidental cards", () => {
  const matches = rankArticles("Redis RDB AOF 区别", [
    item(
      "redis",
      "Redis",
      `Redis overview. ${"other details. ".repeat(90)}\n## 持久化\nRDB stores snapshots. AOF replays writes.`,
    ),
    item("mention", "Agent notes", "Redis is mentioned once."),
  ]);
  assert.deepEqual(
    matches.map(({ article }) => article.article.id),
    ["redis"],
  );
  assert.match(matches[0].excerpt, /RDB stores snapshots\. AOF replays writes/);
});

test("categories participate in scoring alongside tags without double-counting duplicates", () => {
  const matches = rankArticles("Frontend", [
    item("body-mention", "Other", "Mentions frontend briefly once.", {
      date: "2026-02-01T00:00:00.000Z",
    }),
    item("css", "CSS Basics", "Box model and layout.", {
      categories: ["Frontend"],
      date: "2026-01-01T00:00:00.000Z",
    }),
  ]);
  assert.equal(matches[0].article.article.id, "css");

  // Tags keep working identically, and repeating a category as a tag does not inflate score over a newer note
  const tagMatches = rankArticles("gRPC", [
    item("older-dup", "Streaming", "Details", {
      categories: ["gRPC"],
      tags: ["grpc"],
      date: "2026-01-01T00:00:00.000Z",
    }),
    item("newer-tag", "Proxy Design", "Details", {
      categories: ["Dubbo"],
      tags: ["grpc"],
      date: "2026-02-01T00:00:00.000Z",
    }),
  ]);
  assert.deepEqual(
    tagMatches.map(({ article }) => article.article.id),
    ["newer-tag", "older-dup"],
  );
});
