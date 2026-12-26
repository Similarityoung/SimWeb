import type { Root } from "hast";
import { visit } from "unist-util-visit";

// A11Y-01: keep GFM task labels and table headers meaningful to screen readers.
export function rehypeArticleSemantics() {
  return (tree: Root) => {
    visit(tree, "element", (node) => {
      if (node.tagName === "th" && node.children.length === 0)
        node.tagName = "td";

      // GFM starts a tight task item or its first paragraph with the checkbox.
      if (node.tagName !== "li" && node.tagName !== "p") return;
      const [first] = node.children;
      if (
        first?.type !== "element" ||
        first.tagName !== "input" ||
        first.properties.type !== "checkbox"
      )
        return;

      // GFM inserts an unpositioned newline before nested blocks in tight lists.
      const end = node.children.findIndex(
        (child) =>
          child.type === "text" && child.value === "\n" && !child.position,
      );
      const children = node.children.splice(
        0,
        end < 0 ? node.children.length : end,
      );
      node.children.unshift({
        type: "element",
        tagName: "label",
        properties: {},
        children,
      });
    });
  };
}
