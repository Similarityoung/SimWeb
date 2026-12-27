import { expect, test } from "./answer-fixture";

test("composer ignores IME-confirming and post-composition Enter", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "Ask a question" });
  await input.fill("你好");

  const prevented = (kind: "plain" | "composing" | "process") =>
    input.evaluate((element, eventKind) => {
      const event = new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        bubbles: true,
        cancelable: true,
      });
      if (eventKind === "composing")
        Object.defineProperty(event, "isComposing", { value: true });
      if (eventKind === "process")
        Object.defineProperty(event, "keyCode", { value: 229 });
      return !element.dispatchEvent(event);
    }, kind);

  expect(await prevented("composing")).toBe(true);
  await expect(input).toHaveValue("你好");
  expect(await prevented("process")).toBe(true);
  await expect(input).toHaveValue("你好");
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(0);

  await input.dispatchEvent("compositionstart");
  expect(await prevented("plain")).toBe(true);
  await expect(input).toHaveValue("你好");

  await input.dispatchEvent("compositionend", { data: "你好" });
  expect(await prevented("plain")).toBe(true);
  await expect(input).toHaveValue("你好");
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(0);

  await input.dispatchEvent("compositionstart");
  const invertedTimestampPrevented = await input.evaluate((element) => {
    const end = new CompositionEvent("compositionend", {
      data: "你好",
      bubbles: true,
    });
    element.dispatchEvent(end);
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, "timeStamp", {
      value: end.timeStamp - 10,
    });
    return !element.dispatchEvent(event);
  });
  expect(invertedTimestampPrevented).toBe(true);
  await expect(input).toHaveValue("你好");
  expect(await page.evaluate(() => window.__answers.requests.length)).toBe(0);

  await page.waitForTimeout(600);
  expect(await prevented("plain")).toBe(false);

  await input.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__answers.requests.length))
    .toBe(1);
});
