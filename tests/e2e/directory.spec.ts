import { expect, test, type Page } from "@playwright/test";
import { readPublishedArticles } from "../../src/lib/writing/catalog";
import {
  DIRECTORY_PAGE_SIZE,
  directoryFacets,
  directoryHref,
} from "../../src/lib/writing/directory";
import type { Article } from "../../src/lib/writing/types";

const articles = readPublishedArticles("content").map(({ article }) => article);
const notes = articles.filter((article) => article.kind === "notes");
const thoughts = articles.filter((article) => article.kind === "thoughts");

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pickBodyOnlyFixture(items: readonly Article[]) {
  for (const article of items) {
    const metadata = [
      article.title,
      article.summary,
      ...article.categories,
      ...article.tags,
    ]
      .join(" ")
      .toLowerCase();
    const cleanedBody = article.body
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/```[\s\S]*?```/g, " ");
    const tokens = cleanedBody.match(/\b[a-z]{8,20}\b/gi) ?? [];
    for (const rawToken of new Set(tokens.map((t) => t.toLowerCase()))) {
      if (metadata.includes(rawToken)) continue;
      const hitCount = items.filter((candidate) =>
        `${candidate.title} ${candidate.summary} ${candidate.body}`
          .toLowerCase()
          .includes(rawToken),
      ).length;
      if (hitCount >= 1 && hitCount <= 5) {
        return { article, term: rawToken };
      }
    }
  }
  throw new Error("Could not find a body-only search fixture in content/");
}

function pickCrossFilterFixture(items: readonly Article[]) {
  const baseFacets = directoryFacets(items, "notes");
  const allTags = baseFacets.tags.map((item) => item.value);
  for (const { value: category } of baseFacets.categories) {
    const catFacets = directoryFacets(items, "notes", {
      q: "",
      category,
      page: 1,
    });
    const catTagSet = new Set(catFacets.tags.map((item) => item.value));
    const excludedTag = allTags.find((tag) => !catTagSet.has(tag));
    if (!excludedTag) continue;
    for (const { value: tag } of catFacets.tags) {
      const matching = items.filter(
        (article) =>
          article.categories.includes(category) && article.tags.includes(tag),
      );
      if (matching.length < 2) continue;
      const target = matching.find((article) =>
        /[A-Za-z]{3,}/.test(article.title),
      );
      if (!target) continue;
      const term = target.title.match(/[A-Za-z]{3,}/)![0];
      return { category, tag, excludedTag, matching, target, term };
    }
  }
  throw new Error("Could not find a cross-filter fixture in content/");
}

function pickMultiPageSearchTerm(items: readonly Article[]): string {
  const baseFacets = directoryFacets(items, "notes");
  for (const { value } of baseFacets.categories) {
    if (!/^[A-Za-z]{2,}$/.test(value)) continue;
    const hits = items.filter((article) =>
      `${article.title} ${article.summary} ${article.categories.join(" ")} ${article.tags.join(" ")} ${article.body}`
        .toLowerCase()
        .includes(value.toLowerCase()),
    ).length;
    if (hits > 10) return value;
  }
  throw new Error("Could not find a multi-page search term in content/");
}

function pickChineseTitleFixture(items: readonly Article[]) {
  for (const article of items) {
    const match = article.title.match(/[\u4e00-\u9fff]{2,3}/);
    if (!match) continue;
    const term = match[0];
    const hits = items.filter((candidate) =>
      `${candidate.title} ${candidate.summary} ${candidate.body}`.includes(
        term,
      ),
    ).length;
    if (hits >= 1 && hits <= 10) {
      return { article, term };
    }
  }
  throw new Error("Could not find a Chinese search fixture in content/");
}

function pickUntaggedNoteFixture(items: readonly Article[]) {
  const ordered = [...items].sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id, "en"),
  );
  const index = ordered.findIndex(
    (article) => article.categories.length === 0 && article.tags.length === 0,
  );
  if (index < 0) {
    throw new Error(
      "Could not find a note without categories or tags in content/",
    );
  }
  return {
    article: ordered[index],
    pageNumber: Math.floor(index / DIRECTORY_PAGE_SIZE) + 1,
  };
}

const bodyOnlyFixture = pickBodyOnlyFixture(notes);
const crossFixture = pickCrossFilterFixture(notes);
const multiPageTerm = pickMultiPageSearchTerm(notes);
const chineseFixture = pickChineseTitleFixture(notes);
const untaggedNoteFixture = pickUntaggedNoteFixture(notes);

function results(page: Page) {
  return page.getByRole("region", { name: "All articles", exact: true });
}

async function chooseFilter(
  page: Page,
  isMobile: boolean,
  label: "Categories" | "Tags",
  value: string,
) {
  const matcher = new RegExp(`^${escapeRegExp(value || "All")}\\b`);
  if (isMobile) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name: matcher }).click();
  } else {
    await page
      .getByRole("navigation", { name: label, exact: true })
      .getByRole("link", { name: matcher })
      .click();
  }
}

test("ordinary browsing omits redundant count/sort copy and restores reading focus", async ({
  page,
}) => {
  const searchRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/pagefind/"))
      searchRequests.push(request.url());
  });
  await page.goto("/notes");
  await expect(page.getByText(/Latest first|By relevance/)).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText(`${notes.length} notes`);
  const statusBox = await page.getByRole("status").boundingBox();
  expect(statusBox && statusBox.width <= 1 && statusBox.height <= 1).toBe(true);

  const pagination = page.getByRole("navigation", { name: "Notes pages" });
  await expect(pagination).not.toContainText(`of ${notes.length}`);
  await expect(results(page).getByRole("link")).toHaveCount(10);
  const firstPageTitles = await results(page)
    .getByRole("heading", { level: 2 })
    .allTextContents();

  await pagination
    .getByRole("link", { name: "Next", exact: true })
    .press("Enter");
  await expect(page).toHaveURL(/\/notes\?page=2$/);
  await expect(results(page).getByRole("link")).toHaveCount(10);
  const articleLink = results(page).getByRole("link").first();
  await expect(articleLink).toBeFocused();
  await expect(articleLink).toBeInViewport();
  const title = (await articleLink.textContent())?.trim();
  const href = await articleLink.getAttribute("href");
  expect(title).toBeTruthy();
  expect(href).toBeTruthy();
  expect(firstPageTitles).not.toContain(title);
  const articleId = new URL(href!, page.url()).pathname.split("/").at(-1);

  await articleLink.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
  const returnLink = page.getByRole("link", {
    name: "Back to Notes",
    exact: true,
  });
  await expect(returnLink).toHaveAttribute(
    "href",
    `/notes?page=2#article-${articleId}`,
  );
  await returnLink.click();
  await expect(page).toHaveURL(
    new RegExp(`/notes\\?page=2#article-${articleId}$`),
  );
  const restored = results(page).getByRole("link", {
    name: title!,
    exact: true,
  });
  await expect(restored).toBeInViewport();
  await expect(restored).toBeFocused();
  await expect(results(page).getByRole("link")).toHaveCount(10);
  expect(searchRequests).toEqual([]);
});

test("real full-text search finds a body-only term, updates dynamic facets, and survives reload", async ({
  page,
  isMobile,
}) => {
  const { article: target, term } = bodyOnlyFixture;

  await page.goto("/notes");
  const search = page.getByLabel("Search Notes", { exact: true });
  await expect(search).toBeEnabled();
  await search.fill(term);
  await search.press("Enter");
  await expect(page).toHaveURL(
    new RegExp(`/notes\\?q=${encodeURIComponent(term)}$`),
  );
  await expect(
    results(page).getByRole("link", { name: target.title, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("matching search");

  // Search narrows Categories facet counts to match search results
  const resultCount = await results(page).getByRole("link").count();
  if (!isMobile) {
    const categoryNav = page.getByRole("navigation", {
      name: "Categories",
      exact: true,
    });
    await expect(
      categoryNav.getByRole("link", { name: /^All\b/ }),
    ).toContainText(String(resultCount));
  }

  const titles = await results(page)
    .getByRole("heading", { level: 2 })
    .allTextContents();

  await page.reload();
  await expect(page.getByLabel("Search Notes", { exact: true })).toHaveValue(
    term,
  );
  await expect(page.getByRole("status")).toContainText("matching search");
  await expect(results(page).getByRole("heading", { level: 2 })).toHaveText(
    titles,
  );
});

test("a long unmatched word clears both facets without loading fragments and survives Back", async ({
  page,
  isMobile,
}) => {
  const term = "hrlfyzzvxqj";
  const fragments: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/pagefind/fragment/"))
      fragments.push(request.url());
  });
  const search = page.getByRole("searchbox");
  const status = page.getByRole("status");
  const empty = "0 notes matching search";
  await page.goto(`/notes?q=+${term}+&category=dubbo&tag=MCP&page=999`);
  await expect(page).toHaveURL(`/notes?q=${term}&category=Dubbo&tag=mcp`);
  await expect(search).toHaveValue(term);
  await expect(status).toHaveText(empty);
  await expect(
    results(page).getByRole("heading", { name: "No articles found" }),
  ).toBeVisible();

  for (const [label, selected] of [
    ["Categories", "Dubbo"],
    ["Tags", "mcp"],
  ] as const) {
    if (isMobile) await page.getByRole("combobox", { name: label }).click();
    const options = isMobile
      ? page.getByRole("option")
      : page
          .getByRole("navigation", { name: label, exact: true })
          .getByRole("link");
    await expect(options).toHaveText([
      /^All\s*0$/,
      new RegExp(`^${selected}\\s*0$`),
    ]);
    if (isMobile) await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "Remove tag mcp" }).click();
  await expect(page).toHaveURL(`/notes?q=${term}&category=Dubbo`);
  await expect(status).toHaveText(empty);
  await page.getByRole("button", { name: "Remove category Dubbo" }).click();
  await expect(page).toHaveURL(`/notes?q=${term}`);
  await expect(status).toHaveText(empty);

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page).toHaveURL("/notes");
  await expect(search).toBeFocused();
  await expect(status).toHaveText(`${notes.length} notes`);
  await page.goBack();
  await expect(search).toHaveValue(term);
  await expect(status).toHaveText(empty);
  await page.goForward();
  await expect(search).toHaveValue("");
  await search.fill(term);
  await search.press("Enter");
  await expect(page).toHaveURL(`/notes?q=${term}`);
  await expect(status).toHaveText(empty);
  expect(fragments).toEqual([]);
});

test("a whole word in another category keeps that category available", async ({
  page,
  isMobile,
}) => {
  await page.goto("/notes?q=SnapshotHolder&category=Frontend");
  await expect(page.getByRole("status")).toHaveText("0 notes matching search");
  await chooseFilter(page, isMobile, "Categories", "Dubbo");
  await expect(page).toHaveURL("/notes?q=SnapshotHolder&category=Dubbo");
  await expect(results(page).getByRole("link").first()).toBeVisible();
});

for (const name of ["Clear search", "Remove search"]) {
  test(`Back restores the search and page after ${name}`, async ({ page }) => {
    const url = `/notes?q=${encodeURIComponent(multiPageTerm)}&page=2`;
    await page.goto(url);
    await expect(page.getByRole("status")).toContainText("matching search");
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page).toHaveURL("/notes");
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("searchbox")).toHaveValue(multiPageTerm);
    await expect(page.getByRole("status")).toContainText("matching search");
    await page.goForward();
    await expect(page).toHaveURL("/notes");
    await expect(page.getByRole("searchbox")).toHaveValue("");
  });
}

test("Categories and Tags cross-filter counts dynamically and combine with real search", async ({
  page,
  isMobile,
}) => {
  const { category, tag, excludedTag, matching, target, term } = crossFixture;
  const categoryFacets = directoryFacets(notes, "notes", {
    q: "",
    category,
    page: 1,
  });
  const tagFacets = directoryFacets(notes, "notes", {
    q: "",
    tag,
    page: 1,
  });

  await page.goto("/notes");
  await expect(page.getByLabel("Search Notes", { exact: true })).toBeEnabled();

  await chooseFilter(page, isMobile, "Categories", category);
  // Single active filter uses its own remove button without showing global Clear
  const activeFilters = page.getByRole("group", { name: "Active filters" });
  await expect(
    activeFilters.getByRole("button", { name: "Clear", exact: true }),
  ).toHaveCount(0);
  if (!isMobile) {
    const tagNav = page.getByRole("navigation", { name: "Tags", exact: true });
    await expect(tagNav.getByRole("link", { name: /^All\b/ })).toContainText(
      String(categoryFacets.tagTotal),
    );
    await expect(
      tagNav.getByRole("link", {
        name: new RegExp(`^${escapeRegExp(tag)}\\b`),
      }),
    ).toContainText(String(matching.length));
    // Zero-hit tags under the selected category are hidden
    await expect(
      tagNav.getByRole("link", {
        name: new RegExp(`^${escapeRegExp(excludedTag)}\\b`),
      }),
    ).toHaveCount(0);
  }

  await chooseFilter(page, isMobile, "Tags", tag);
  await expect(
    activeFilters.getByRole("button", { name: "Clear", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(
    `${matching.length} ${matching.length === 1 ? "note" : "notes"}`,
  );
  await expect(results(page).getByRole("link")).toHaveCount(matching.length);

  if (!isMobile) {
    const categoryNav = page.getByRole("navigation", {
      name: "Categories",
      exact: true,
    });
    await expect(
      categoryNav.getByRole("link", { name: /^All\b/ }),
    ).toContainText(String(tagFacets.categoryTotal));
    await expect(
      categoryNav.getByRole("link", {
        name: new RegExp(`^${escapeRegExp(category)}\\b`),
      }),
    ).toContainText(String(matching.length));
  }

  const search = page.getByLabel("Search Notes", { exact: true });
  await search.fill(term);
  await search.press("Enter");
  await expect(page.getByRole("status")).toContainText("matching search");
  await expect(
    results(page).getByRole("link", { name: target.title, exact: true }),
  ).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(params.get("q")).toBe(term);
  expect(params.get("category")).toBe(category);
  expect(params.get("tag")).toBe(tag);
  for (const href of await results(page)
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")))) {
    expect(
      matching.some(
        (article) =>
          new URL(href!, "https://simi.host").pathname === article.href,
      ),
    ).toBe(true);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("clicking an active filter toggles it off on desktop, and URL params normalize case/whitespace/aliases", async ({
  page,
  isMobile,
}) => {
  const { category, tag, matching } = crossFixture;
  const noisy = `/notes?category=+${encodeURIComponent(category.toLowerCase())}+&tag=+${encodeURIComponent(tag.toUpperCase())}+`;
  await page.goto(noisy);
  await expect(page).toHaveURL(
    new RegExp(
      `/notes\\?category=${escapeRegExp(encodeURIComponent(category))}&tag=${escapeRegExp(encodeURIComponent(tag))}$`,
    ),
  );
  await expect(results(page).getByRole("link")).toHaveCount(matching.length);

  // Alias normalization: Front -> Frontend (when Frontend notes exist)
  const frontendNotes = notes.filter((n) => n.categories.includes("Frontend"));
  if (frontendNotes.length > 0) {
    await page.goto("/notes?category=Front");
    await expect(page).toHaveURL(/\/notes\?category=Frontend$/);
    await expect(results(page).getByRole("link")).toHaveCount(
      Math.min(frontendNotes.length, 10),
    );
  }

  if (!isMobile) {
    await page.goto(
      `/notes?category=${encodeURIComponent(category)}&tag=${encodeURIComponent(tag)}`,
    );
    await chooseFilter(page, false, "Tags", tag);
    await expect(page).toHaveURL(
      new RegExp(
        `/notes\\?category=${escapeRegExp(encodeURIComponent(category))}$`,
      ),
    );
    await chooseFilter(page, false, "Categories", category);
    await expect(page).toHaveURL(/\/notes$/);
  }
});

test("article detail page category and tag links jump back into filtered notes", async ({
  page,
}) => {
  const target = crossFixture.target;
  const expectedCategory = target.categories[0];
  const expectedTag = target.tags[0];

  await page.goto(target.href);
  const categoryLink = page
    .getByRole("list", { name: "Categories" })
    .getByRole("link", { name: expectedCategory, exact: true });
  await expect(categoryLink).toBeVisible();
  await categoryLink.click();
  await expect(page).toHaveURL(
    new RegExp(
      `/notes\\?category=${escapeRegExp(encodeURIComponent(expectedCategory))}$`,
    ),
  );
  await expect(
    results(page).getByRole("link", { name: target.title, exact: true }),
  ).toBeVisible();

  await page.goto(target.href);
  const tagLink = page
    .getByRole("list", { name: "Tags" })
    .getByRole("link", { name: expectedTag, exact: true });
  await expect(tagLink).toBeVisible();
  await tagLink.click();
  await expect(page).toHaveURL(
    new RegExp(
      `/notes\\?tag=${escapeRegExp(encodeURIComponent(expectedTag))}$`,
    ),
  );
  await expect(
    results(page).getByRole("link", { name: target.title, exact: true }),
  ).toBeVisible();
});

test("unknown metadata remains clearable and out-of-range pages normalize", async ({
  page,
}) => {
  await page.goto("/notes?category=not-a-published-category");
  await expect(page.getByRole("status")).toHaveText("0 notes");
  await expect(
    results(page).getByRole("heading", { name: "No articles found" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/category=not-a-published-category$/);
  await page
    .getByRole("button", {
      name: "Remove category not-a-published-category",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/\/notes$/);
  await expect(results(page).getByRole("link")).toHaveCount(10);

  await page.goto("/notes?page=999");
  const lastPage = Math.ceil(notes.length / 10);
  await expect(page).toHaveURL(new RegExp(`/notes\\?page=${lastPage}$`));
  await expect(results(page).getByRole("link")).toHaveCount(
    notes.length - (lastPage - 1) * 10,
  );
  await expect(
    page
      .getByRole("navigation", { name: "Notes pages" })
      .getByRole("link", { name: `Page ${lastPage}`, exact: true }),
  ).toHaveAttribute("aria-current", "page");
});

test("Thoughts is a minimal timeline and ignores search and metadata parameters", async ({
  page,
}) => {
  const searchRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/pagefind/"))
      searchRequests.push(request.url());
  });
  await page.goto("/thoughts?q=ignored&category=ignored&tag=ignored&page=999");
  await expect(page).toHaveURL(/\/thoughts$/);
  await expect(page.getByRole("status")).toHaveText(
    `${thoughts.length} thoughts`,
  );
  await expect(results(page).getByRole("link")).toHaveCount(thoughts.length);
  await expect(
    results(page).getByRole("heading", { level: 2 }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Thoughts pages" }),
  ).toHaveCount(0);
  await expect(page.getByRole("search")).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  for (const name of ["Categories", "Tags"])
    await expect(
      page.getByRole("navigation", { name, exact: true }),
    ).toHaveCount(0);
  await expect(results(page).getByRole("heading", { level: 3 })).toHaveText(
    thoughts.map((article) => article.title),
  );
  expect(searchRequests).toEqual([]);

  const link = results(page).getByRole("link").last();
  const title = (await link.textContent())?.trim();
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
  await expect(page.getByRole("list", { name: "Categories" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Tags" })).toHaveCount(0);
  await page
    .getByRole("link", { name: "Back to Thoughts", exact: true })
    .click();
  await expect(
    results(page).getByRole("link", { name: title!, exact: true }),
  ).toBeFocused();
});

test("a late real search fragment cannot replace the directory after clearing", async ({
  page,
}) => {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.abort(),
  );
  let releaseFragments!: () => void;
  const fragmentGate = new Promise<void>((resolve) => {
    releaseFragments = resolve;
  });
  let noticeFragment!: () => void;
  const fragmentStarted = new Promise<void>((resolve) => {
    noticeFragment = resolve;
  });
  await page.route("**/pagefind/fragment/*.pf_fragment", async (route) => {
    noticeFragment();
    await fragmentGate;
    await route.continue();
  });

  try {
    await page.goto("/notes");
    const search = page.getByLabel("Search Notes", { exact: true });
    await expect(search).toBeEnabled();
    await search.fill(bodyOnlyFixture.term);
    await search.press("Enter");
    await fragmentStarted;
    await expect(page.getByRole("status")).toHaveText("Searching…");
    await page
      .getByRole("button", { name: "Remove search", exact: true })
      .click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.getByRole("status")).toHaveText(`${notes.length} notes`);
    await expect(results(page).getByRole("link")).toHaveCount(10);
    const titles = await results(page)
      .getByRole("heading", { level: 2 })
      .allTextContents();

    releaseFragments();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/notes$/);
    await expect(search).toHaveValue("");
    await expect(page.getByRole("status")).toHaveText(`${notes.length} notes`);
    await expect(results(page).getByRole("heading", { level: 2 })).toHaveText(
      titles,
    );
  } finally {
    releaseFragments();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("normalizing a late search page preserves an unfinished IME draft", async ({
  page,
}) => {
  let releaseFragments!: () => void;
  const fragmentGate = new Promise<void>((resolve) => {
    releaseFragments = resolve;
  });
  let noticeFragment!: () => void;
  const fragmentStarted = new Promise<void>((resolve) => {
    noticeFragment = resolve;
  });
  await page.route("**/pagefind/fragment/*.pf_fragment", async (route) => {
    noticeFragment();
    await fragmentGate;
    await route.continue();
  });

  try {
    const encodedBodyTerm = encodeURIComponent(bodyOnlyFixture.term);
    await page.goto(`/notes?q=${encodedBodyTerm}&page=999`);
    const search = page.getByLabel("Search Notes", { exact: true });
    await expect(search).toBeEnabled();
    await fragmentStarted;
    await search.dispatchEvent("compositionstart");
    await search.fill(chineseFixture.term);
    await expect(search).toHaveValue(chineseFixture.term);
    await expect(page).toHaveURL(
      new RegExp(`/notes\\?q=${escapeRegExp(encodedBodyTerm)}&page=999$`),
    );

    releaseFragments();
    await expect(page).toHaveURL(
      new RegExp(`/notes\\?q=${escapeRegExp(encodedBodyTerm)}$`),
    );
    await expect(page.getByRole("status")).toContainText("matching search");
    await expect(search).toHaveValue(chineseFixture.term);
    await expect(
      results(page).getByRole("link", {
        name: bodyOnlyFixture.article.title,
        exact: true,
      }),
    ).toBeVisible();

    await search.dispatchEvent("compositionend", { data: chineseFixture.term });
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"))
      .toBe(chineseFixture.term);
    await expect(search).toHaveValue(chineseFixture.term);
    await expect(page.getByRole("status")).toContainText("matching search");
    await expect(
      results(page).getByRole("link", {
        name: chineseFixture.article.title,
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    releaseFragments();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("leaving the directory cancels a pending input debounce", async ({
  page,
}) => {
  await page.goto("/notes");
  await expect(page.getByRole("status")).toHaveText(`${notes.length} notes`);
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 10_000);
  await page
    .getByLabel("Search Notes", { exact: true })
    .fill("unfinished draft");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Projects", exact: true })
    .click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.clock.fastForward(500);
  await expect(page).toHaveURL(/\/projects$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Projects.", exact: true }),
  ).toBeVisible();
});

test("reopening Notes cancels the old query draft even on the same pathname", async ({
  page,
}) => {
  await page.goto(`/notes?q=${encodeURIComponent(multiPageTerm)}`);
  await expect(page.getByRole("status")).toContainText("matching search");
  const search = page.getByLabel("Search Notes", { exact: true });
  await expect(search).toHaveValue(multiPageTerm);
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 10_000);
  await search.fill(bodyOnlyFixture.term);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Notes", exact: true })
    .click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.clock.fastForward(500);
  await expect(page).toHaveURL(/\/notes$/);
  await expect(search).toHaveValue("");
  await expect(page.getByRole("status")).toHaveText(`${notes.length} notes`);
});

test("full-text pages load only their results and restore a cold search after reading", async ({
  page,
}) => {
  const fragments = new Set<string>();
  page.on("request", (request) => {
    if (request.url().includes("/pagefind/fragment/"))
      fragments.add(request.url());
  });
  await page.goto(`/notes?q=${encodeURIComponent(multiPageTerm)}`);
  await expect(page.getByRole("status")).toContainText("matching search");
  const total = Number(
    (await page.getByRole("status").textContent())!.split(" ")[0],
  );
  expect(total).toBeGreaterThan(10);
  await expect(results(page).getByRole("link")).toHaveCount(10);
  expect(fragments.size).toBe(10);
  const firstTitles = await results(page)
    .getByRole("heading", { level: 2 })
    .allTextContents();
  await page
    .getByRole("navigation", { name: "Notes pages" })
    .getByRole("link", { name: "Next", exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`q=${escapeRegExp(encodeURIComponent(multiPageTerm))}&page=2$`),
  );
  await expect(page.getByRole("status")).toContainText("matching search");
  await expect(results(page).getByRole("link")).toHaveCount(
    Math.min(total - 10, 10),
  );
  const article = results(page).getByRole("link").first();
  await expect(article).toBeFocused();
  await expect(article).toBeInViewport();
  const title = (await article.textContent())?.trim();
  expect(firstTitles).not.toContain(title);
  await article.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
  // A reload drops the in-memory search module before returning to the directory.
  await page.reload();
  await page.getByRole("link", { name: "Back to Notes", exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `q=${escapeRegExp(encodeURIComponent(multiPageTerm))}&page=2#article-`,
    ),
  );
  const restored = results(page).getByRole("link", {
    name: title!,
    exact: true,
  });
  await expect(restored).toBeFocused();
  await expect(restored).toBeInViewport();
});

test("Back cancels a pending search page's scroll and focus change", async ({
  page,
}) => {
  const url = `/notes?q=${encodeURIComponent(multiPageTerm)}`;
  await page.goto(url);
  const status = page.getByRole("status");
  await expect(status).toContainText("matching search");
  const next = page.getByRole("link", { name: "Next", exact: true });
  const fragments = Promise.withResolvers<void>();
  await page.route("**/pagefind/fragment/*.pf_fragment", async (route) => {
    await fragments.promise;
    await route.continue();
  });
  try {
    await next.click();
    await expect(status).toHaveText("Searching…");
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(status).toContainText("matching search");
  } finally {
    fragments.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }
  await page.waitForLoadState("networkidle");
  await expect(next).toBeInViewport();
  await expect(results(page).getByRole("link").first()).not.toBeFocused();
});

test("a failed search index is explicit and a refresh recovers the real results", async ({
  page,
}) => {
  await page.route("**/pagefind/pagefind.js", (route) => route.abort("failed"));
  await page.goto(`/notes?q=${encodeURIComponent(bodyOnlyFixture.term)}`);
  await expect(
    page.getByRole("alert").filter({ hasText: "Search couldn’t load" }),
  ).toBeVisible();
  await expect(results(page)).toHaveCount(0);
  await page.unroute("**/pagefind/pagefind.js");
  await page.getByRole("button", { name: "Refresh page", exact: true }).click();
  await expect(
    results(page).getByRole("link", {
      name: bodyOnlyFixture.article.title,
      exact: true,
    }),
  ).toBeVisible();
});

test("history navigation discards an unfinished draft and restores both filters", async ({
  page,
  isMobile,
}) => {
  const { category, tag, matching } = crossFixture;
  await page.goto("/notes");
  await expect(page.getByLabel("Search Notes", { exact: true })).toBeEnabled();
  await chooseFilter(page, isMobile, "Categories", category);
  await chooseFilter(page, isMobile, "Tags", tag);
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 10_000);
  await page.getByLabel("Search Notes", { exact: true }).fill("pending memory");
  await page.goBack();
  await page.clock.fastForward(500);
  await expect(page).toHaveURL(
    new RegExp(
      `/notes\\?category=${escapeRegExp(encodeURIComponent(category))}$`,
    ),
  );
  await expect(page.getByLabel("Search Notes", { exact: true })).toHaveValue(
    "",
  );
  await page.goForward();
  await expect(page).toHaveURL(
    new RegExp(
      `category=${escapeRegExp(encodeURIComponent(category))}&tag=${escapeRegExp(encodeURIComponent(tag))}$`,
    ),
  );
  await expect(page.getByRole("status")).toHaveText(
    `${matching.length} ${matching.length === 1 ? "note" : "notes"}`,
  );
});

test("a note without categories or tags omits orphan separators and placeholder copy", async ({
  page,
}) => {
  const { article, pageNumber } = untaggedNoteFixture;
  const expectedCardDate = new Date(article.date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const expectedHeaderDate = article.date.slice(0, 10);

  await page.goto(directoryHref("notes", { q: "", page: pageNumber }));
  const card = results(page).locator(`#article-${article.id} article`);
  await expect(card).toBeVisible();
  const cardMeta = card.locator("time").locator("..");
  await expect(cardMeta).toHaveText(expectedCardDate);
  await expect(cardMeta.locator(":scope > *")).toHaveCount(1);

  await card.getByRole("link", { name: article.title, exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`${escapeRegExp(article.href)}(?:\\?|$)`),
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    article.title,
  );
  const header = page.locator("article header");
  const headerMeta = header.locator("time").locator("..");
  await expect(headerMeta).toHaveText(expectedHeaderDate);
  await expect(headerMeta.locator(":scope > *")).toHaveCount(1);
  await expect(header.locator(":scope > *")).toHaveCount(3);
  await expect(header.getByRole("list", { name: "Categories" })).toHaveCount(0);
  await expect(header.getByRole("list", { name: "Tags" })).toHaveCount(0);
});
