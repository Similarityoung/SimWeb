import { expect, test } from "./answer-fixture";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`real stream progress gates cards and submission (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    await page.evaluate(() => {
      window.__answers.manual = true;
    });
    await page.getByRole("button", { name: /^Notes/ }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Topic Notes" }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__answers.pending.length))
      .toBe(1);
    await page.evaluate(() => window.__answers.advance());
    await expect(page.getByTestId("streaming-text")).toHaveText("Hello! H");
    await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(0);
    await page.getByRole("combobox").fill("Next question");
    await expect(
      page.getByRole("button", { name: "Send question" }),
    ).toBeDisabled();
    await page.evaluate(() => window.__answers.advance(2));
    await expect(page.getByTestId("streaming-text")).toHaveText(
      "Hello! Here is a selection of m",
    );
    await page.evaluate(() => window.__answers.advance(3));
    // The business object is complete, but transport finish has not arrived.
    await expect(page.getByTestId("answer")).toHaveAttribute(
      "data-state",
      "streaming",
    );
    await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(0);
    await page.evaluate(() => window.__answers.flush());
    await expect(page.getByTestId("answer")).toHaveAttribute(
      "data-state",
      "complete",
    );
    await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(3);
    await expect(
      page.getByRole("button", { name: "Send question" }),
    ).toBeEnabled();
  });
}

test("clear cancels a pending response and starts a clean session", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.__answers.manual = true;
  });
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  await page.evaluate(() => window.__answers.advance(2));
  await expect(page.getByTestId("streaming-text")).not.toBeEmpty();
  await page.getByRole("button", { name: "Clear conversation" }).click();
  await expect(page.getByTestId("exchange")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(0);
  await page.getByRole("button", { name: /^Thoughts/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  await page.evaluate(() => window.__answers.flush());
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  await expect(page.getByTestId("exchange")).toHaveCount(1);
  expect(
    await page.evaluate(() =>
      Object.keys(window.__answers.requests.at(-1) ?? {}),
    ),
  ).toEqual(["question"]);
});

test("navigation preserves a live request without replaying it", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.__answers.manual = true;
  });
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  await page.evaluate(() => window.__answers.advance(2));
  await expect(page.getByTestId("streaming-text")).not.toBeEmpty();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Notes", exact: true })
    .click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.evaluate(() => window.__answers.flush());
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  await expect(page.getByTestId("streaming-text")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Play with Bot" }),
  ).not.toHaveAttribute("data-scene", "complete");
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(1);
});

test("disconnect after complete data never shows cards", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.__answers.manual = true;
    window.__answers.disconnectBeforeFinish = true;
  });
  await page.getByRole("button", { name: /^Projects/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  await page.evaluate(() => window.__answers.flush());
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(0);
  await page.evaluate(() => {
    window.__answers.disconnectBeforeFinish = false;
  });
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  expect(await page.evaluate(() => window.__answers.requests.at(-1))).toEqual({
    question: { type: "topic", topic: "notes" },
  });
  await page.evaluate(() => window.__answers.flush());
  await expect(page.getByTestId("answer").last()).toHaveAttribute(
    "data-state",
    "complete",
  );
});

test("stream updates do not pull a reader away from earlier messages", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  await page.evaluate(() => {
    window.__answers.manual = true;
  });
  await page.getByRole("button", { name: /^About Me/ }).click();
  await expect
    .poll(() => page.evaluate(() => window.__answers.pending.length))
    .toBe(1);
  const region = page.getByRole("region", { name: "Conversation" });
  await region.evaluate((element) => {
    element.scrollTop = 0;
    element.dispatchEvent(new Event("scroll"));
  });
  await page.evaluate(() => window.__answers.advance(3));
  await expect(page.getByTestId("answer").last()).toHaveAttribute(
    "data-state",
    "streaming",
  );
  expect(await region.evaluate((element) => element.scrollTop)).toBe(0);
  await page.evaluate(() => window.__answers.flush());
  await expect(page.getByTestId("answer").last()).toHaveAttribute(
    "data-state",
    "complete",
  );
  expect(await region.evaluate((element) => element.scrollTop)).toBe(0);
});

test("T1b skips Turnstile across rapid topic and free-text submissions with 0/5/3/4 cards", async ({
  page,
}) => {
  await page.goto("/");
  for (const [label, expectedCards] of [
    ["About Me", 0],
    ["Projects", 5],
    ["Notes", 3],
    ["Thoughts", 4],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    const current = page.getByTestId("exchange").last();
    await expect(
      current.getByRole("heading", { level: 2, name: `Topic ${label}` }),
    ).toBeVisible();
    await expect(current.getByTestId("answer")).toHaveAttribute(
      "data-state",
      "complete",
    );
    await expect(
      current.getByTestId("answer").getByRole("article"),
    ).toHaveCount(expectedCards);
  }
  await page.getByRole("combobox").fill("再介绍一下");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByTestId("answer").last()).toHaveAttribute(
    "data-state",
    "complete",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Similarityoung",
  );
  await expect(
    page.getByTestId("exchange").last().getByRole("heading", { level: 2 }),
  ).toHaveAttribute("lang", "zh-CN");
  await expect(
    page.getByTestId("answer").last().locator("p").first(),
  ).toHaveAttribute("lang", "en");
  await expect(page.getByRole("main").getByRole("status")).toHaveAttribute(
    "lang",
    "en",
  );
  expect(await page.evaluate(() => window.__answers.accessChecks)).toBe(0);
  expect(await page.evaluate(() => window.__answers.handshakes)).toBe(0);
  expect(await page.evaluate(() => !!window.turnstile)).toBe(false);
  expect(await page.evaluate(() => window.__answers.requests)).toEqual([
    { question: { type: "topic", topic: "about" } },
    { question: { type: "topic", topic: "projects" } },
    { question: { type: "topic", topic: "notes" } },
    { question: { type: "topic", topic: "thoughts" } },
    { question: { type: "text", text: "再介绍一下" } },
  ]);
});

test("server challenge replays the stateless request once without duplicating the exchange", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    window.__answers.challengeNext = true;
  });
  await page.getByRole("button", { name: /^Projects/ }).click();
  await expect(page.getByTestId("answer")).toHaveAttribute(
    "data-state",
    "complete",
  );
  await expect(page.getByTestId("exchange")).toHaveCount(1);
  const requests = await page.evaluate(() => window.__answers.requests);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[0]).toEqual({
    question: { type: "topic", topic: "projects" },
  });
  expect(await page.evaluate(() => window.__answers.accessChecks)).toBe(0);
  expect(await page.evaluate(() => window.__answers.tokens)).toEqual([
    "test-token-1",
  ]);
});

for (const [status, message] of [
  [402, /budget has been reached/],
  [429, /Too many questions/],
] as const)
  test(`STATE-01 shows a single ${status} alert without verification or retry`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate((code) => {
      window.__answers.failNext = code;
    }, status);
    await page.getByRole("button", { name: /^Projects/ }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(message);
    await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(0);
    expect(await page.evaluate(() => window.__answers.requests.length)).toBe(1);
    expect(await page.evaluate(() => window.__answers.handshakes)).toBe(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
