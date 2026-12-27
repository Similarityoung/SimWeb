import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeCategories,
  normalizeCategory,
  normalizeTag,
  normalizeTags,
  parseTaxonomyList,
} from "./taxonomy";

test("normalizeCategory trims whitespace, resolves aliases, and keeps unknown labels", () => {
  assert.equal(normalizeCategory("  Agent  "), "Agent");
  assert.equal(normalizeCategory("agent"), "Agent");
  assert.equal(normalizeCategory("Front"), "Frontend");
  assert.equal(normalizeCategory("front-end"), "Frontend");
  assert.equal(normalizeCategory("MIT6.824"), "Distributed Systems");
  assert.equal(normalizeCategory("mit  6.824"), "Distributed Systems");
  assert.equal(normalizeCategory("distributed-systems"), "Distributed Systems");
  assert.equal(normalizeCategory("Golang"), "Go");
  assert.equal(normalizeCategory("Dubbo-go-Pixiu"), "Dubbo");
  assert.equal(normalizeCategory("  System   Design "), "System Design");
  assert.equal(normalizeCategory("Constructor"), "Constructor");
  assert.equal(normalizeCategory("   "), "");
});

test("normalizeTag trims, strips leading #, lowercases, and resolves controlled aliases", () => {
  assert.equal(normalizeTag("  MCP  "), "mcp");
  assert.equal(normalizeTag("#RAG"), "rag");
  assert.equal(normalizeTag("gRPC"), "grpc");
  assert.equal(normalizeTag("Dubbo"), "dubbo");
  assert.equal(normalizeTag("Dubbo Admin"), "dubbo-admin");
  assert.equal(normalizeTag("Hot-100"), "hot100");
  assert.equal(normalizeTag("提示词"), "prompt-engineering");
  assert.equal(normalizeTag("learn"), "learning");
  assert.equal(normalizeTag("distribute"), "distributed-systems");
  assert.equal(normalizeTag("#Constructor"), "constructor");
  assert.equal(normalizeTag("  "), "");
  assert.equal(normalizeTag("###"), "");
});

test("list normalization deduplicates aliased and differently cased entries in order", () => {
  assert.deepEqual(
    normalizeCategories([
      " Front ",
      "Frontend",
      "MIT6.824",
      "Distributed Systems",
    ]),
    ["Frontend", "Distributed Systems"],
  );
  assert.deepEqual(
    normalizeTags(["MCP", " mcp ", "#mcp", "提示词", "prompt-engineering"]),
    ["mcp", "prompt-engineering"],
  );
});

test("parseTaxonomyList handles YAML null, single values, numbers, blank entries, and rejects invalid shapes", () => {
  assert.deepEqual(parseTaxonomyList(undefined, "tags", "a.md"), []);
  assert.deepEqual(parseTaxonomyList(null, "tags", "a.md"), []);
  assert.deepEqual(parseTaxonomyList("", "tags", "a.md"), []);
  assert.deepEqual(parseTaxonomyList("  ", "categories", "a.md"), []);
  assert.deepEqual(parseTaxonomyList("Front", "categories", "a.md"), [
    "Frontend",
  ]);
  assert.deepEqual(parseTaxonomyList("MCP", "tags", "a.md"), ["mcp"]);
  assert.deepEqual(parseTaxonomyList(2026, "tags", "a.md"), ["2026"]);
  assert.deepEqual(
    parseTaxonomyList(
      [" Agent ", null, "", "agent", 6.824],
      "categories",
      "a.md",
    ),
    ["Agent", "6.824"],
  );
  assert.throws(
    () => parseTaxonomyList(true, "tags", "bad.md"),
    /bad\.md: tags must be/,
  );
  assert.throws(
    () => parseTaxonomyList({ name: "mcp" }, "tags", "bad.md"),
    /bad\.md: tags must be/,
  );
  assert.throws(
    () => parseTaxonomyList(["mcp", { bad: true }], "tags", "bad.md"),
    /bad\.md: tags entries must be/,
  );
  assert.throws(
    () => parseTaxonomyList([Number.NaN], "tags", "bad.md"),
    /bad\.md: tags entries must be/,
  );
});
