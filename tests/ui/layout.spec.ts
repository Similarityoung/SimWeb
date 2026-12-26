import { expect, test } from "@playwright/test";

for (const path of [
  "/",
  "/notes",
  "/notes?page=2",
  "/notes/dubbo-admin-application-instance-model",
  "/projects",
  "/about",
]) {
  test(`${path} has no page-level horizontal scroll at 320px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const width = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(width.scroll).toBeLessThanOrEqual(width.client + 1);
  });
}

test("long unknown filters fit the sidebar and the open mobile menu", async ({
  page,
}) => {
  const value = "ArchivedCategoryWithALongUnbrokenNameThatNeedsToWrap";
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/notes?category=${value}`);
  const hint = page.getByText(/No articles in/);
  await expect(hint).toBeVisible();
  expect
    .soft(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth))
    .toBe(true);

  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole("combobox", { name: "Categories" }).click();
  const menu = page.getByRole("listbox");
  await expect(menu).toBeInViewport({ ratio: 1 });
  const selected = menu.getByRole("option", { name: new RegExp(value) });
  expect(
    await selected.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await menu.getByRole("option", { name: /^All/ }).click();
  await expect(page).toHaveURL("/notes");
});

test("article code blocks stay inside the viewport at 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/notes/go-language-learning-notes");
  await page.evaluate(() => document.fonts.ready);
  const layout = await page.evaluate(() => {
    const root = document.documentElement;
    const blocks = [...document.querySelectorAll("article pre")];
    return {
      client: root.clientWidth,
      scroll: root.scrollWidth,
      contained: blocks.every((block) => {
        const rect = block.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= root.clientWidth;
      }),
      scrollable: blocks.some((block) => block.scrollWidth > block.clientWidth),
    };
  });
  expect(layout.scroll).toBeLessThanOrEqual(layout.client + 1);
  expect(layout.contained).toBe(true);
  expect(layout.scrollable).toBe(true);
});
