import { expect, test } from "./answer-fixture";

test("conversation survives reading and navigation, then clears on reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    document.documentElement.dataset.navigationProbe = "same-document";
  });
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(1);
  const firstNote = page
    .getByTestId("exchange")
    .first()
    .getByRole("link")
    .first();
  await expect(firstNote).toBeVisible();
  await page
    .getByRole("combobox", { name: "Ask a question" })
    .fill("Show me your projects");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(2);
  const noteTitle = (await firstNote.textContent())?.trim();
  const noteHref = await firstNote.getAttribute("href");
  expect(noteHref).toMatch(/\?from=conversation$/);
  await expect(
    page.getByTestId("exchange").last().getByTestId("answer"),
  ).toHaveAttribute("data-state", "complete", { timeout: 8_000 });
  await firstNote.scrollIntoViewIfNeeded();
  const conversation = page.getByRole("region", { name: "Conversation" });
  const previousScrollTop = await conversation.evaluate((element) =>
    Math.round(element.scrollTop),
  );
  await firstNote.click();
  await expect(page).toHaveURL(/\?from=conversation$/);
  expect(`${new URL(page.url()).pathname}${new URL(page.url()).search}`).toBe(
    noteHref,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(noteTitle!);
  await expect(
    page.getByRole("link", { name: "Back to conversation" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to conversation" }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(2);
  await expect
    .poll(() =>
      conversation.evaluate((element) => Math.round(element.scrollTop)),
    )
    .toBe(previousScrollTop);
  await expect(page.locator("html")).toHaveAttribute(
    "data-navigation-probe",
    "same-document",
  );
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Notes", exact: true })
    .click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.goBack();
  await expect(page.getByTestId("exchange")).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Similarityoung", exact: true }),
  ).toBeVisible();
});

test("menus open full catalogs, cards have the expected destinations, and direct links work", async ({
  page,
}) => {
  await page.goto("/projects");
  await expect(
    page.getByRole("link", { name: "Dubbo-go-Pixiu, view on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/apache/dubbo-go-pixiu");
  const internship = page.getByRole("article", {
    name: "Xianyu AI Engineering",
  });
  await expect(internship).toContainText("Internship · Xianyu");
  await expect(internship.getByRole("link")).toHaveCount(0);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Thoughts" })
    .click();
  const firstThought = page
    .getByRole("region", { name: "All articles" })
    .getByRole("link")
    .first();
  const thoughtTitle = (await firstThought.textContent())?.trim();
  await firstThought.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    thoughtTitle!,
  );
  await expect(
    page.getByRole("link", { name: "Back to Thoughts" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    thoughtTitle!,
  );
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { name: "Similarityoung", exact: true }),
  ).toBeVisible();
  const response = await page.goto("/notes/not-selected");
  expect(response?.status()).toBe(404);
});

test("direct and refreshed articles use a directory return", async ({
  page,
}) => {
  await page.goto("/notes/interview-llm-prompt");
  await expect(
    page.getByRole("link", { name: "All notes" }).first(),
  ).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: /^Notes/ }).click();
  const note = page.getByTestId("exchange").first().getByRole("link").first();
  await expect(note).toBeVisible();
  await note.click();
  await expect(
    page.getByRole("link", { name: "Back to conversation" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("link", { name: "All notes" }).first(),
  ).toBeVisible();
});

test("keyboard article navigation moves focus to the new heading", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Notes/ }).click();
  const note = page.getByTestId("exchange").first().getByRole("link").first();
  await expect(note).toBeVisible();
  const title = (await note.textContent())?.trim();
  await note.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(note).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?from=conversation$/);
  const heading = page.getByRole("heading", { level: 1, name: title! });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAttribute("tabindex", "-1");
  await expect
    .poll(() =>
      heading.evaluate((element) => element.matches(":focus-visible")),
    )
    .toBe(true);

  await page.goto("/notes/interview-llm-prompt");
  await expect(page.getByRole("heading", { level: 1 })).not.toBeFocused();
});

test("Obsidian links open published articles without reloading the page", async ({
  page,
}) => {
  await page.goto("/notes/interview-agent-architecture-tools");
  await page.evaluate(() => {
    document.documentElement.dataset.navigationProbe = "same-document";
  });
  const link = page.getByRole("link", {
    name: "范式说明与课程中的框架示例",
  });
  await expect(link).toHaveAttribute(
    "href",
    "/notes/agent-patterns-and-frameworks",
  );
  await link.click();
  await expect(page).toHaveURL(/\/notes\/agent-patterns-and-frameworks$/);
  await expect(page.locator("html")).toHaveAttribute(
    "data-navigation-probe",
    "same-document",
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("article focus preserves restored history scroll positions", async ({
  page,
}) => {
  await page.goto("/notes/interview-agent-architecture-tools");
  const link = page.getByRole("link", {
    name: "范式说明与课程中的框架示例",
  });
  await link.scrollIntoViewIfNeeded();
  const previousScroll = await page.evaluate(() => Math.round(scrollY));
  expect(previousScroll).toBeGreaterThan(0);

  await link.click();
  await expect(page).toHaveURL(/\/notes\/agent-patterns-and-frameworks$/);
  const nextHeading = page.getByRole("heading", {
    level: 1,
    name: "开发范式与框架",
  });
  await expect(nextHeading).toBeFocused();
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/notes\/interview-agent-architecture-tools$/);
  const previousHeading = page.getByRole("heading", {
    level: 1,
    name: "Agent 架构与工具",
  });
  await expect(previousHeading).toBeFocused();
  await expect
    .poll(async () =>
      page.evaluate(
        (expected) => Math.abs(Math.round(scrollY) - expected),
        previousScroll,
      ),
    )
    .toBeLessThanOrEqual(1);

  await page.goForward();
  await expect(page).toHaveURL(/\/notes\/agent-patterns-and-frameworks$/);
  await expect(nextHeading).toBeFocused();
});

test("writing and project cards use article roots with stretched heading links", async ({
  page,
}) => {
  await page.goto("/notes");
  await expect(page.locator("main article h2 a").first()).toBeAttached();
  await expect(page.locator("main a article")).toHaveCount(0);

  await page.goto("/projects");
  await expect(page.locator("main article h2 a").first()).toBeAttached();
  await expect(page.locator("main a article")).toHaveCount(0);
  await expect(
    page.getByRole("article", { name: "Xianyu AI Engineering" }),
  ).toBeAttached();
  await expect(page.locator("article article")).toHaveCount(0);

  await page.goto("/");
  await page.getByRole("button", { name: /^Projects/ }).click();
  await expect(
    page.getByRole("article", { name: "Xianyu AI Engineering" }),
  ).toBeAttached();
  await expect(
    page.getByTestId("exchange").locator("article h3 a").first(),
  ).toBeAttached();
  await expect(page.getByTestId("exchange").locator("a article")).toHaveCount(
    0,
  );
});

test("topic submission preserves unfinished draft while free-text submit and clear reset it", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  await input.fill("An unfinished question");
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { level: 2, name: "Topic Notes" }),
  ).toBeVisible();
  await expect(input).toHaveValue("An unfinished question");
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(2);
  await expect(input).toHaveValue("");
  await input.fill("Another unfinished question");
  await page.getByRole("button", { name: "Clear conversation" }).click();
  await expect(input).toHaveValue("");
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Send question" }),
  ).toBeDisabled();
});

test("long continuous questions wrap without horizontal scrolling", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  await input.fill("a".repeat(300));
  await page.getByRole("button", { name: "Send question" }).click();
  const conversation = page.getByRole("region", { name: "Conversation" });
  await expect(conversation).toContainText("a".repeat(300));
  await expect(input).toHaveValue("");
  await expect
    .poll(() =>
      conversation.evaluate(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
    )
    .toBe(true);
});
