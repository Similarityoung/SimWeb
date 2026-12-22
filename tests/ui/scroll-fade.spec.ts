import type { Locator } from "@playwright/test";
import { expect, test } from "../e2e/answer-fixture";

async function contrastWithBody(edge: Locator, direction: "top" | "bottom") {
  return edge.evaluate((element, side) => {
    const cue = getComputedStyle(element, "::after");
    const cueColor =
      side === "top" ? cue.borderBottomColor : cue.borderTopColor;
    const background = getComputedStyle(document.body).backgroundColor;
    const rgb = (value: string) =>
      value
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number);
    const luminance = (value: string) => {
      const [red, green, blue] = rgb(value).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const [lighter, darker] = [luminance(cueColor), luminance(background)].sort(
      (a, b) => b - a,
    );
    return (lighter + 0.05) / (darker + 0.05);
  }, direction);
}

test("conversation fades only the scrollable edges", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.__answers.manual = true;
  });
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(1);

  const area = page.getByRole("region", { name: "Conversation" });
  const top = page.getByTestId("scroll-fade-top");
  const bottom = page.getByTestId("scroll-fade-bottom");

  await expect(top).toHaveAttribute("data-visible", "false");
  await expect(bottom).toHaveAttribute("data-visible", "false");

  await area.evaluate((element) => {
    const spacer = document.createElement("div");
    spacer.style.height = "2000px";
    element.firstElementChild?.append(spacer);
  });
  await expect(bottom).toHaveAttribute("data-visible", "true");
  await expect(top).toHaveAttribute("data-visible", "false");

  await area.evaluate((element) => {
    element.scrollTop = 100;
  });
  await expect(top).toHaveAttribute("data-visible", "true");
  await expect(bottom).toHaveAttribute("data-visible", "true");
  expect(await contrastWithBody(top, "top")).toBeGreaterThanOrEqual(3);
  expect(await contrastWithBody(bottom, "bottom")).toBeGreaterThanOrEqual(3);

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await contrastWithBody(top, "top")).toBeGreaterThanOrEqual(3);
  expect(await contrastWithBody(bottom, "bottom")).toBeGreaterThanOrEqual(3);

  await area.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(top).toHaveAttribute("data-visible", "true");
  await expect(bottom).toHaveAttribute("data-visible", "false");

  await area.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(top).toHaveAttribute("data-visible", "false");
  await expect(bottom).toHaveAttribute("data-visible", "true");

  await area.evaluate((element) => {
    element.scrollTop = 100;
  });
  await page.emulateMedia({ forcedColors: "active" });
  await expect(top).toHaveAttribute("data-visible", "true");
  await expect(bottom).toHaveAttribute("data-visible", "true");
  expect(await contrastWithBody(top, "top")).toBeGreaterThanOrEqual(3);
  expect(await contrastWithBody(bottom, "bottom")).toBeGreaterThanOrEqual(3);
  await expect
    .poll(() => top.evaluate((element) => getComputedStyle(element).opacity))
    .toBe("1");
  expect(
    await top.evaluate(
      (element) => getComputedStyle(element, "::after").borderBottomWidth,
    ),
  ).toBe("5px");
});
