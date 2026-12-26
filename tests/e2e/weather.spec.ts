import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./answer-fixture";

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
const result = "Near Lisbon · 16.5 °C · Clear sky";

test("slash menu completes into a pill before submitting and never asks the model", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let calls = 0;
  await page.route("**/api/weather", (route) => {
    calls++;
    expect(route.request().method()).toBe("POST");
    expect(route.request().postData()).toBeNull();
    return route.fulfill({ json: weather });
  });
  await page.goto("/");
  const input = page.getByLabel("Ask a question");
  await input.fill("/");
  const option = page.getByRole("option", { name: /\/weather/ });
  await expect(option).toBeVisible();
  await expect(input).toHaveAttribute("aria-expanded", "true");
  await input.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  const axe = await new AxeBuilder({ page }).include("form").analyze();
  expect(axe.violations).toEqual([]);
  await input.press("Escape");
  await expect(option).toBeHidden();
  await expect(input).toHaveValue("/");
  await input.press("w");
  await input.press("ArrowUp");
  await page.keyboard.down("Enter");
  await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
  await expect(input).toHaveValue("");
  // Holding the completion key is not a second confirmation.
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(option).toBeHidden();
  await expect(input).toBeFocused();
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  expect(calls).toBe(0);
  await input.press("Enter");
  await expect(
    page.getByRole("heading", { level: 2, name: "Skill /weather" }),
  ).toBeVisible();
  const card = page.getByRole("article", {
    name: "Current weather near Lisbon",
  });
  await expect(
    card.getByRole("heading", { level: 3, name: "Near Lisbon" }),
  ).toBeVisible();
  await expect(card.getByText("16.5 °C")).toBeVisible();
  await expect(card.getByText("Clear sky")).toBeVisible();
  await expect(
    card.getByRole("list", { name: "5-day forecast" }),
  ).toBeVisible();
  await expect(card.getByText(/Approximate IP location/)).toBeVisible();
  await expect(page.getByTestId("answer")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toHaveText(result);
  await expect(page.getByRole("link", { name: /Open-Meteo/ })).toHaveAttribute(
    "href",
    "https://open-meteo.com/",
  );
  await expect(page.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by/4.0/",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(calls).toBe(1);
  expect(
    await page.evaluate(() => [
      window.__answers.requests.length,
      window.__answers.accessRequests,
      window.__answers.tokens.length,
    ]),
  ).toEqual([0, 0, 0]);
});

test("Tab completes the selected command into a pill once and otherwise navigates normally", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/weather", (route) => {
    requests++;
    return route.fulfill({ json: weather });
  });
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  const send = page.getByRole("button", { name: "Send question" });
  await input.fill("/w");
  await input.press("ArrowDown");
  await input.press("Tab");
  await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  expect(requests).toBe(0);
  await input.press("Tab");
  await expect(send).toBeFocused();
  await send.press("Enter");
  await expect(page.getByRole("main").getByRole("status")).toHaveText(result);
  expect(requests).toBe(1);
  await input.fill("/");
  await expect(input).toHaveAccessibleDescription(/Tab to complete/);
  await input.press("Shift+Tab");
  await expect(input).not.toBeFocused();
  await expect(input).toHaveValue("/");
  await input.focus();
  await input.press("Escape");
  await input.press("Tab");
  await expect(send).toBeFocused();
  await expect(input).toHaveValue("/");
  // Backspace removes an active pill cleanly; clicking a blurred pill refocuses.
  await input.fill("/weather");
  const pill = page.getByTestId("active-skill-pill");
  await expect(pill).toBeVisible();
  await input.blur();
  await expect(input).not.toBeFocused();
  await pill.click();
  await expect(input).toBeFocused();
  await input.press("Backspace");
  await expect(pill).toHaveCount(0);
  await expect(input).toHaveValue("");
});

test("pointer completion preserves arguments and invalid commands stay silent without a pill", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Ask a question");
  await input.fill("  /we  Paris");
  await expect(page.getByRole("listbox")).toBeHidden();
  for (let i = 0; i < "  Paris".length; i++) await input.press("ArrowLeft");
  const option = page.getByRole("option");
  if (isMobile) await option.tap();
  else await option.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("  /weather  Paris");
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  expect(
    await input.evaluate((element: HTMLInputElement) => element.selectionStart),
  ).toBe(10);
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(input).toHaveValue("  /weather  Paris");
  // Typing extra arguments after a pill unwraps it to plain text silently.
  await input.fill("/weather");
  await expect(page.getByTestId("active-skill-pill")).toBeVisible();
  await input.type(" Paris");
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/weather Paris");
  // Pasting 300 characters onto an active pill stays within MAX_QUESTION_LENGTH.
  await input.fill("/weather");
  await expect(page.getByTestId("active-skill-pill")).toBeVisible();
  await input.fill("a".repeat(300));
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  expect((await input.inputValue()).length).toBe(300);
  expect(await input.inputValue()).toMatch(/^\/weathera+$/);
  await input.fill("/unknown");
  await input.press("Enter");
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await expect(input).toHaveValue("/unknown");
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  expect(await page.evaluate(() => window.__answers.accessRequests)).toBe(0);
});

test("composition and its confirming Enter cannot complete or submit a command", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Ask a question");
  await input.fill("/we");
  await input.dispatchEvent("compositionstart");
  await expect(page.getByRole("option")).toBeHidden();
  await input.press("ArrowDown");
  await input.press("Enter");
  await input.evaluate((e: HTMLInputElement) => e.form?.requestSubmit());
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await input.dispatchEvent("compositionend");
  await input.press("Enter");
  await input.evaluate((e: HTMLInputElement) => e.form?.requestSubmit());
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await expect(input).toHaveValue("/we");
  await expect(page.getByTestId("exchange")).toHaveCount(0);
});

test("real IME composition after Tab pill completion unwraps cleanly and never locks composer", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  const send = page.getByRole("button", { name: "Send question" });
  await input.fill("/w");
  await input.press("Tab");
  await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
  await expect(input).toBeFocused();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", {
    text: "ni",
    selectionStart: 2,
    selectionEnd: 2,
  });
  await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
  await expect(input).toHaveValue("ni");
  await cdp.send("Input.insertText", { text: "你" });
  await cdp.detach();

  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/weather你");

  await page.waitForTimeout(700);
  await input.fill("/");
  await expect(page.getByRole("option", { name: /\/weather/ })).toBeVisible();

  await input.fill("What have you built?");
  await input.press("Enter");
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(1);

  await input.fill("And writing?");
  await send.click();
  await expect(page.getByTestId("exchange")).toHaveCount(2);
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(2);
});

test("direct IME composition of /weather defers pill activation until commit and executes on Enter", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/weather", (route) => {
    calls++;
    return route.fulfill({ json: weather });
  });
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  await input.click();
  await page.keyboard.type("/");
  await expect(input).toHaveValue("/");

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", {
    text: "w",
    selectionStart: 1,
    selectionEnd: 1,
  });
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/w");

  await cdp.send("Input.imeSetComposition", {
    text: "weather",
    selectionStart: 7,
    selectionEnd: 7,
  });
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/weather");

  await cdp.send("Input.insertText", { text: "weather" });
  await cdp.detach();

  await expect(page.getByTestId("active-skill-pill")).toHaveText("weather");
  await expect(input).toHaveValue("");

  await page.waitForTimeout(700);
  await input.press("Enter");
  await expect(
    page.getByRole("article", { name: "Current weather near Lisbon" }),
  ).toBeVisible();
  expect(calls).toBe(1);
});

test("cancelling direct IME composition of /weather restores Backspace and Enter without blur", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  await input.click();
  await page.keyboard.type("/");

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", {
    text: "w",
    selectionStart: 1,
    selectionEnd: 1,
  });
  await cdp.send("Input.imeSetComposition", {
    text: "weather",
    selectionStart: 7,
    selectionEnd: 7,
  });
  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/weather");

  await cdp.send("Input.imeSetComposition", {
    text: "",
    selectionStart: 0,
    selectionEnd: 0,
  });
  await cdp.detach();

  await expect(page.getByTestId("active-skill-pill")).toHaveCount(0);
  await expect(input).toHaveValue("/");
  await expect(input).toBeFocused();

  await page.waitForTimeout(700);
  await input.press("Backspace");
  await expect(input).toHaveValue("");

  await input.fill("What have you built?");
  await input.press("Enter");
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(1);
});

test("weather stays out of short history and last shown references", async ({
  page,
}) => {
  await page.route("**/api/weather", (route) =>
    route.fulfill({ json: weather }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  const input = page.getByLabel("Ask a question");
  for (const count of [1, 2]) {
    await input.fill("/weather");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(
      page
        .getByTestId("exchange")
        .nth(count)
        .getByRole("article", { name: "Current weather near Lisbon" }),
    ).toBeVisible();
  }
  await input.fill("第二篇");
  await input.press("Enter");
  await expect(
    page.getByTestId("exchange").last().getByTestId("answer"),
  ).toHaveAttribute("data-state", "complete");
  await expect(
    page.getByTestId("exchange").getByRole("heading", { level: 2 }),
  ).toHaveText([
    "What have you been learning?",
    "Skill /weather",
    "Skill /weather",
    "第二篇",
  ]);
  const requests = await page.evaluate(() => window.__answers.requests);
  expect(requests).toHaveLength(2);
  expect(requests[1].previous?.question).toBe("What have you been learning?");
  expect(requests[1].lastShownReferences).toHaveLength(5);
  expect(JSON.stringify(requests)).not.toMatch(/weather|Lisbon/);
});

test("weather failures stay local and are not retried", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/weather", (route) => {
    const status = [422, 429, 503, 0, 200][calls++];
    return status
      ? route.fulfill({ status, body: "not a forecast" })
      : route.abort();
  });
  await page.goto("/");
  const input = page.getByLabel("Ask a question");
  const unavailable = /temporarily unavailable/;
  for (const expected of [
    /estimate your location/,
    /Too many requests/,
    unavailable,
    unavailable,
    unavailable,
  ]) {
    await input.fill("/weather");
    await input.press("Enter");
    await expect(
      page.getByTestId("exchange").last().getByRole("alert"),
    ).toHaveText(expected);
  }
  await expect(
    page.getByRole("heading", { name: "Skill /weather" }),
  ).toHaveCount(5);
  await expect(page.getByRole("link", { name: "Open-Meteo" })).toHaveCount(0);
  expect(calls).toBe(5);
  await expect(page.getByTestId("exchange")).toHaveCount(5);
  expect(await page.evaluate(() => window.__answers.accessRequests)).toBe(0);
});

test("weather remains pending across navigation and clear aborts and discards late results", async ({
  page,
}) => {
  await page.addInitScript((weather) => {
    const original = window.fetch;
    window.fetch = (url, init) => {
      if (url !== "/api/weather") return original(url, init);
      init?.signal?.addEventListener(
        "abort",
        () => (document.body.dataset.cancelled = "yes"),
      );
      return new Promise<Response>((resolve) =>
        window.addEventListener(
          "finish-weather",
          () => resolve(Response.json(weather)),
          { once: true },
        ),
      );
    };
  }, weather);
  await page.goto("/");
  const input = page.getByLabel("Ask a question");
  await input.fill("/weather");
  await input.press("Enter");
  await expect(page.getByTestId("waiting-indicator")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Skill /weather" }),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(
    "Checking weather…",
  );
  await input.fill("draft");
  await expect(
    page.getByRole("button", { name: "Send question" }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("waiting-indicator")).toBeVisible();
  await page.getByRole("button", { name: "Clear conversation" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-cancelled", "yes");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-weather")));
  await expect(input).toHaveValue("");
  await expect(page.getByTestId("exchange")).toHaveCount(0);
});
