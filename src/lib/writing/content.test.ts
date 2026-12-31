import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readPublishedArticles } from "./catalog";
import { getArticle, getArticleSummaries } from "./content.server";

function article(slug: string, extra = ""): string {
  return `---
title: ${slug}
type: notes
date: 2025-01-01
draft: false
slug: ${slug}
summary: A short summary
categories: [Go]
tags: [study]
${extra}---
Body for ${slug}`;
}

test("published articles come from frontmatter; drafts and non-article files stay out", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-writing-"));
  try {
    mkdirSync(path.join(directory, "Go"));
    mkdirSync(path.join(directory, "_Templates"));
    writeFileSync(path.join(directory, "README.md"), "No frontmatter");
    writeFileSync(
      path.join(directory, "_Templates", "template.md"),
      "No frontmatter",
    );
    writeFileSync(
      path.join(directory, "Go", "published.md"),
      article("a-note"),
    );
    writeFileSync(
      path.join(directory, "Go", "draft.md"),
      article("draft-note").replace("draft: false", "draft: true"),
    );
    const result = readPublishedArticles(directory);
    assert.equal(result.length, 1);
    assert.equal(result[0].article.aiIndex, false);
    assert.equal(result[0].article.href, "/notes/a-note");
    assert.deepEqual(result[0].article.categories, ["Go"]);
    assert.equal(result[0].article.body.trim(), "Body for a-note");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("invalid publication metadata and duplicate slugs fail before publication", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-writing-"));
  try {
    writeFileSync(path.join(directory, "one.md"), article("same-slug"));
    writeFileSync(path.join(directory, "two.md"), article("same-slug"));
    assert.throws(() => readPublishedArticles(directory), /duplicate slug/);
    writeFileSync(
      path.join(directory, "two.md"),
      article("second-slug").replace("type: notes", "type: unknown"),
    );
    assert.throws(() => readPublishedArticles(directory), /type must be/);
    writeFileSync(
      path.join(directory, "two.md"),
      article("second-slug").replace("summary: A short summary\n", ""),
    );
    assert.throws(() => readPublishedArticles(directory), /summary must be/);
    writeFileSync(
      path.join(directory, "two.md"),
      article("second-slug").replace("draft: false\n", ""),
    );
    assert.throws(() => readPublishedArticles(directory), /draft must be/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("frontmatter taxonomy handles YAML null, scalars, aliases, deduplication, and invalid shapes", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "simweb-writing-"));
  try {
    writeFileSync(
      path.join(directory, "null-and-scalar.md"),
      `---
title: Null and scalar
type: notes
date: 2025-01-01
draft: false
slug: null-and-scalar
summary: Handles null tags and scalar category
categories: Front
tags:
---
Body`,
    );
    writeFileSync(
      path.join(directory, "aliases.md"),
      `---
title: Aliased
type: notes
date: 2025-01-02
draft: false
slug: aliased-note
summary: Aliases and dedupe
categories:
  - " MIT6.824 "
  - Distributed Systems
tags:
  - MCP
  - " mcp "
  - 提示词
  - 2026
---
Body`,
    );
    const result = readPublishedArticles(directory);
    const bySlug = new Map(
      result.map(({ article: item }) => [item.slug, item]),
    );
    assert.deepEqual(bySlug.get("null-and-scalar")?.categories, ["Frontend"]);
    assert.deepEqual(bySlug.get("null-and-scalar")?.tags, []);
    assert.deepEqual(bySlug.get("aliased-note")?.categories, [
      "Distributed Systems",
    ]);
    assert.deepEqual(bySlug.get("aliased-note")?.tags, [
      "mcp",
      "prompt-engineering",
      "2026",
    ]);

    writeFileSync(
      path.join(directory, "invalid-tags.md"),
      `---
title: Bad tags
type: notes
date: 2025-01-03
draft: false
slug: bad-tags
summary: Invalid boolean tag
tags: true
---
Body`,
    );
    assert.throws(() => readPublishedArticles(directory), /tags must be/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("server queries expose summaries and original bodies at the matching route", () => {
  const summaries = getArticleSummaries();
  assert.ok(summaries.length > 0);
  for (const summary of summaries) {
    assert.equal("body" in summary, false);
    assert.equal("file" in summary, false);
    assert.ok(getArticle(summary.kind, summary.slug)?.body);
  }
  assert.equal(getArticle("notes", "../../README"), undefined);
});

test("ai_index accepts only boolean opt-in", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "simweb-index-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const parse = (value: string) => {
    writeFileSync(
      path.join(dir, "note.md"),
      article("note", `ai_index: ${value}\n`),
    );
    return readPublishedArticles(dir)[0].article.aiIndex;
  };
  assert.equal(parse("true"), true);
  assert.equal(parse("false"), false);
  for (const value of ['"true"', "null", "1"])
    assert.throws(() => parse(value), /ai_index/);
});
