import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const forecast = [
  { date: "2026-12-26", highC: -7, lowC: -16 },
  { date: "2026-12-27", highC: -5, lowC: -13 },
  { date: "2026-12-28", highC: -3, lowC: -10 },
  { date: "2026-12-29", highC: -1, lowC: -8 },
  { date: "2026-12-30", highC: 2, lowC: -6 },
];

for (const colorScheme of ["light", "dark"] as const) {
  test(`weather card fits its conversation and exposes named fields in ${colorScheme} mode`, async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const place = isMobile
      ? "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch"
      : "Lisbon";
    await page.route("**/api/weather", (route) =>
      route.fulfill({
        json: {
          place,
          temperatureC: -12.5,
          condition: "Thunderstorm with heavy hail",
          scene: "storm",
          isDay: true,
          forecast,
        },
      }),
    );
    await page.goto("/");
    await expect(page.locator("html")).toContainClass(colorScheme);
    const input = page.getByRole("combobox", { name: "Ask a question" });
    await input.fill("/weather");
    await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
    await input.press("Enter");
    const card = page.getByRole("article", {
      name: `Current weather near ${place}`,
    });
    await expect(card).toBeVisible();
    await expect(card.getByText("Temperature", { exact: true })).toHaveCount(1);
    await expect(card.getByText("Conditions", { exact: true })).toHaveCount(1);
    await expect(card.getByText("-12.5 °C")).toBeVisible();
    await expect(card.getByText("Thunderstorm with heavy hail")).toBeVisible();
    const list = card.getByRole("list", { name: "5-day forecast" });
    await expect(list).toBeVisible();
    const items = list.getByRole("listitem");
    await expect(items).toHaveCount(5);
    await expect(items.first()).toContainText(/Sat.*High -7°.*Low -16°/i);
    await expect(items.last()).toContainText(/Wed.*High 2°.*Low -6°/i);
    const attribution = card.locator("footer");
    expect((await attribution.innerText()).replace(/\s+/g, " ").trim()).toBe(
      "Approximate IP location Open-Meteo CC BY 4.0",
    );
    for (const [name, href] of [
      ["Open-Meteo", "https://open-meteo.com/"],
      ["CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"],
    ] as const) {
      const link = attribution.getByRole("link", { name });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveCSS("font-size", "11px");
      await expect(link).toHaveCSS("line-height", "16px");
      await expect(link).toHaveCSS("text-decoration-line", "underline");
      await expect(link).toHaveCSS("text-decoration-style", "dotted");
      await expect(link).toHaveCSS("text-decoration-thickness", "1px");
      await link.click({ trial: true });
    }
    const conversation = page.getByRole("region", { name: "Conversation" });
    expect(
      await conversation.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    const axe = await new AxeBuilder({ page })
      .include('[data-testid="exchange"]')
      .analyze();
    expect(axe.violations).toEqual([]);
    expect(
      axe.incomplete.filter((entry) => entry.id === "aria-prohibited-attr"),
    ).toEqual([]);
  });
}
