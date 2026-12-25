import assert from "node:assert/strict";
import test from "node:test";
import { fromMarkdown } from "mdast-util-from-markdown";
import { remarkStripDuplicateTitle } from "./strip-duplicate-title";

test("strips a leading top-level h1 that duplicates the article title", () => {
  const tree = fromMarkdown("# Dubbo Admin\n\nBody paragraph\n\n## Section");
  remarkStripDuplicateTitle("Dubbo Admin")(tree);
  assert.deepEqual(
    tree.children.map((node) => node.type),
    ["paragraph", "heading"],
  );
});

test("keeps a leading h1 when its text differs from the article title", () => {
  const tree = fromMarkdown("# Go\n\nBody paragraph");
  remarkStripDuplicateTitle("Go 语言八股问答")(tree);
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children[0].type, "heading");
});

test("keeps non-leading h1 headings in the body", () => {
  const tree = fromMarkdown("Intro\n\n# Same Title");
  remarkStripDuplicateTitle("Same Title")(tree);
  assert.equal(tree.children.length, 2);
});
