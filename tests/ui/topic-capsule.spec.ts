import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../e2e/answer-fixture";

const weather = {
  place: "Lisbon",
  temperatureC: 16.5,
  condition: "Clear sky",
  scene: "clear",
  isDay: true,
  forecast: [
    { date: "2026-12-26", highC: 20, lowC: 11 },
    { date: "2026-12-27", highC: 19, lowC: 12 },
    { date: "2026-12-28", highC: 16, lowC: 10 },
    { date: "2026-12-29", highC: 17, lowC: 9 },
    { date: "2026-12-30", highC: 21, lowC: 12 },
  ],
};

for (const colorScheme of ["light", "dark"] as const) {
  test(`Topic capsule aligns with Skill /weather, preserves draft, and fits 320px in ${colorScheme} mode`, async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.route("**/api/weather", (route) =>
      route.fulfill({ json: weather }),
    );
    await page.goto("/");
    await expect(page.locator("html")).toContainClass(colorScheme);

    const input = page.getByRole("combobox", { name: "Ask a question" });
    await input.fill("Unsent composer draft");
    await page.getByRole("button", { name: /^Notes/ }).click();
    const topicExchange = page.getByTestId("exchange").first();
    const topicHeading = topicExchange.getByRole("heading", {
      level: 2,
      name: "Topic Notes",
    });
    await expect(topicHeading).toBeVisible();
    await expect(topicExchange.getByTestId("answer")).toHaveAttribute(
      "data-state",
      "complete",
    );
    // Unsent composer draft survives Topic card click.
    await expect(input).toHaveValue("Unsent composer draft");

    // Run /weather and compare visual alignment with Topic capsule.
    await input.fill("/weather");
    await input.press("Enter");
    const weatherExchange = page.getByTestId("exchange").nth(1);
    const skillHeading = weatherExchange.getByRole("heading", {
      level: 2,
      name: "Skill /weather",
    });
    await expect(skillHeading).toBeVisible();
    await expect(
      weatherExchange.getByRole("article", {
        name: "Current weather near Lisbon",
      }),
    ).toBeVisible();

    // Submit a free-text question (right-aligned bubble).
    await input.fill("展开第二篇");
    await page.getByRole("button", { name: "Send question" }).click();
    const freeExchange = page.getByTestId("exchange").nth(2);
    const freeHeading = freeExchange.getByRole("heading", { level: 2 });
    await expect(freeHeading).toHaveText("展开第二篇");
    await expect(freeExchange.getByTestId("answer")).toHaveAttribute(
      "data-state",
      "complete",
    );
    await expect(input).toHaveValue("");

    const metrics = await page.evaluate(() => {
      const exchanges = [
        ...document.querySelectorAll('[data-testid="exchange"]'),
      ];
      const [topicEl, skillEl, freeEl] = exchanges;
      const topicH2 = topicEl.querySelector("h2")!;
      const skillH2 = skillEl.querySelector("h2")!;
      const freeH2 = freeEl.querySelector("h2")!;
      const topicPill = topicH2.querySelectorAll("span")[1]!;
      const skillPill = skillH2.querySelectorAll("span")[1]!;
      const topicTrack = topicEl.querySelector(":scope > div")!;
      const skillTrack = skillEl.querySelector(":scope > div")!;
      return {
        topicLeft: topicH2.getBoundingClientRect().left,
        skillLeft: skillH2.getBoundingClientRect().left,
        freeLeft: freeH2.getBoundingClientRect().left,
        topicPillBg: getComputedStyle(topicPill).backgroundColor,
        skillPillBg: getComputedStyle(skillPill).backgroundColor,
        topicPillRadius: getComputedStyle(topicPill).borderTopLeftRadius,
        skillPillRadius: getComputedStyle(skillPill).borderTopLeftRadius,
        topicTrackBorder: getComputedStyle(topicTrack).borderLeftWidth,
        skillTrackBorder: getComputedStyle(skillTrack).borderLeftWidth,
        docOverflow:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      };
    });

    expect(Math.abs(metrics.topicLeft - metrics.skillLeft)).toBeLessThanOrEqual(
      1,
    );
    expect(metrics.freeLeft).toBeGreaterThan(metrics.topicLeft + 20);
    expect(metrics.topicPillBg).toBe(metrics.skillPillBg);
    expect(metrics.topicPillRadius).toBe("8px");
    expect(metrics.skillPillRadius).toBe("8px");
    expect(metrics.topicTrackBorder).toBe(metrics.skillTrackBorder);
    expect(metrics.docOverflow).toBe(false);

    const axe = await new AxeBuilder({ page })
      .include('[aria-label="Conversation"]')
      .analyze();
    expect(axe.violations).toEqual([]);
  });
}
