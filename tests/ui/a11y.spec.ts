import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", name: "home" },
  { path: "/notes", name: "notes" },
  { path: "/notes?page=2", name: "notes-page-2" },
  { path: "/thoughts", name: "thoughts" },
  { path: "/projects", name: "projects" },
  { path: "/about", name: "about" },
] as const;

for (const target of pages) {
  test(`${target.name} exposes accessible names and valid landmark attributes`, async ({
    page,
  }) => {
    await page.goto(target.path);
    const results = await new AxeBuilder({ page })
      .withRules([
        "aria-command-name",
        "aria-input-field-name",
        "aria-prohibited-attr",
        "aria-toggle-field-name",
        "button-name",
        "input-button-name",
        "label-content-name-mismatch",
        "link-name",
        "region",
        "select-name",
      ])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("non-home routes do not eagerly load Turnstile", async ({ page }) => {
  const turnstileRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("challenges.cloudflare.com/turnstile"))
      turnstileRequests.push(request.url());
  });
  for (const path of ["/projects", "/notes", "/thoughts", "/about"]) {
    await page.goto(path);
    await expect(
      page.getByRole("region", { name: "Security verification" }),
    ).toHaveCount(0);
  }
  expect(turnstileRequests).toEqual([]);
});

for (const path of [
  "/notes/go-language-learning-notes",
  "/notes/dubbo-admin-application-instance-model",
]) {
  test(`${path} keeps scrollable code and diagram regions keyboard-focusable`, async ({
    page,
  }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withRules(["aria-prohibited-attr", "scrollable-region-focusable"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("blank table corners are not announced as unnamed column headers", async ({
  page,
}) => {
  await page.goto("/notes/generative-software-engineering-agent-native");
  const comparison = page.getByRole("table").filter({ hasText: "Ralph Loop" });
  await expect(comparison.getByRole("columnheader")).toHaveText([
    "Ralph Loop",
    "/goal",
  ]);
});

test("article checklist items expose their task text as the checkbox name", async ({
  page,
}) => {
  await page.goto("/notes/pixiu-mcp-authorization-design");
  const tasks = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("checkbox") });
  await expect(tasks.first()).toBeVisible();
  for (const task of await tasks.all()) {
    const checkbox = task.getByRole("checkbox");
    await expect(checkbox).toBeDisabled();
    await expect(checkbox).toHaveAccessibleName(
      (await task.innerText()).trim(),
    );
  }
});

test("skip link stays fixed over the header when focused", async ({ page }) => {
  await page.goto("/");
  const headerTopBefore = await page
    .locator("header")
    .evaluate((element) => element.getBoundingClientRect().top);
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  const metrics = await skip.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      position: style.position,
      paddingTop: parseFloat(style.paddingTop),
      paddingLeft: parseFloat(style.paddingLeft),
    };
  });
  const headerTopAfter = await page
    .locator("header")
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(metrics.position).toBe("fixed");
  expect(metrics.paddingTop).toBeGreaterThan(0);
  expect(metrics.paddingLeft).toBeGreaterThan(0);
  expect(headerTopAfter).toBe(headerTopBefore);
});
