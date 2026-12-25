import type { Heading, PhrasingContent, Root } from "mdast";

function plainText(nodes: readonly PhrasingContent[]): string {
  return nodes
    .map((node) => {
      if ("value" in node && typeof node.value === "string") return node.value;
      if ("children" in node && Array.isArray(node.children))
        return plainText(node.children as PhrasingContent[]);
      return "";
    })
    .join("");
}

export function remarkStripDuplicateTitle(title: string) {
  const normalized = title.trim();
  return (tree: Root) => {
    const first = tree.children[0];
    if (
      first?.type === "heading" &&
      (first as Heading).depth === 1 &&
      plainText(first.children).trim() === normalized
    ) {
      tree.children.shift();
    }
  };
}
