import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", name: "home" },
  { path: "/notes", name: "notes" },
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
        "link-name",
        "region",
        "select-name",
      ])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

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
