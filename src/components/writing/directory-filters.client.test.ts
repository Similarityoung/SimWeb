import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FACET_COLLAPSE_THRESHOLD,
  FACET_PREVIEW_COUNT,
  visibleFacetSlice,
} from "./directory-filters";

const makeFacets = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    value: `tag-${String(index + 1).padStart(2, "0")}`,
    count: count - index,
  }));

test("short facet lists stay fully expanded without overflow controls", () => {
  const facets = makeFacets(FACET_COLLAPSE_THRESHOLD);
  assert.deepEqual(visibleFacetSlice(facets, undefined, false), {
    visible: facets,
    hiddenCount: 0,
  });
});

test("long facet lists fold to preview size while retaining an active tail item", () => {
  const facets = makeFacets(14);
  const collapsed = visibleFacetSlice(facets, undefined, false);
  assert.equal(collapsed.visible.length, FACET_PREVIEW_COUNT);
  assert.equal(collapsed.hiddenCount, 14 - FACET_PREVIEW_COUNT);

  const withActiveTail = visibleFacetSlice(facets, "tag-13", false);
  assert.equal(withActiveTail.visible.length, FACET_PREVIEW_COUNT + 1);
  assert.equal(withActiveTail.visible.at(-1)?.value, "tag-13");
  assert.equal(withActiveTail.hiddenCount, 14 - (FACET_PREVIEW_COUNT + 1));

  const expanded = visibleFacetSlice(facets, "tag-13", true);
  assert.equal(expanded.visible.length, 14);
  assert.equal(expanded.hiddenCount, 0);
});
