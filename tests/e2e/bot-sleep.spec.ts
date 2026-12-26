import type { Page } from "@playwright/test";
import { expect, test } from "./answer-fixture";
import { openIdle, botOf, svgOf, setHidden } from "./bot-page";

const bodyRatio = (page: Page) =>
  svgOf(page).evaluate((svg) => {
    const body = svg.querySelector("g[transform] > path");
    return body
      ? body.getBoundingClientRect().width / svg.getBoundingClientRect().width
      : 0;
  });
const gatherParticleCount = (page: Page) =>
  svgOf(page).evaluate(
    (svg) =>
      [...svg.querySelectorAll("circle")].filter(
        (part) =>
          part.style.display !== "none" &&
          Number(part.getAttribute("opacity")) > 0.1 &&
          getComputedStyle(part).fill !== "none",
      ).length,
  );
const visibleGatherCount = (page: Page) =>
  svgOf(page).evaluate((svg) => {
    const body = svg.querySelector("g[transform] > path");
    if (!body) return 0;
    return [...svg.querySelectorAll("circle")].filter(
      (part) =>
        part.style.display !== "none" &&
        Number(part.getAttribute("opacity")) > 0.1 &&
        Boolean(
          body.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING,
        ) &&
        getComputedStyle(part).fill !== getComputedStyle(body).fill,
    ).length;
  });

test("60 seconds without activity sleeps; movement resets the deadline and wakes only once", async ({
  page,
}) => {
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  const svg = svgOf(page);
  await page.clock.fastForward(59_000);
  await expect(svg).not.toHaveAttribute("data-state", "powering-down");
  await page.mouse.move(4, 4);
  await page.clock.fastForward(59_000);
  await expect(svg).not.toHaveAttribute("data-state", "powering-down");
  await page.clock.fastForward(1_100);
  await expect(svg).toHaveAttribute("data-state", "powering-down");
  await page.clock.fastForward(30_000);
  await expect(svg).toHaveAttribute("data-state", "powering-down");
  await page.mouse.move(12, 4);
  await expect(svg).toHaveAttribute("data-state", "spawning");
  await page.clock.runFor(650);
  expect(await gatherParticleCount(page)).toBeGreaterThanOrEqual(3);
  await page.mouse.move(20, 4);
  await expect(svg).toHaveAttribute("data-state", "spawning");
  await page.clock.fastForward(1_450);
  await expect(svg).toHaveAttribute("data-state", "idle");
  await page.clock.fastForward(19_000);
  await page.keyboard.press("Shift");
  await page.clock.fastForward(11_100);
  await expect(botOf(page)).toHaveAttribute("data-scene", "idle-expression");
});

test("activity during the sleep transition reverses without snapping to the dot", async ({
  page,
}) => {
  const start = new Date("2026-09-26T00:00:00Z");
  await page.clock.install({ time: start });
  await openIdle(page);
  // Host latency between reads must not advance a partially shrinking body.
  await page.clock.pauseAt(new Date(start.getTime() + 10_000));
  await page.keyboard.press("Shift");
  const svg = svgOf(page);
  await page.clock.fastForward(60_100);
  await expect(svg).toHaveAttribute("data-state", "powering-down");
  await page.clock.runFor(32);
  const beforeWake = await bodyRatio(page);
  expect(beforeWake).toBeGreaterThan(0.5);
  await page.mouse.move(12, 4);
  await expect(svg).toHaveAttribute("data-state", "spawning");
  await page.clock.runFor(48);
  expect(await bodyRatio(page)).toBeGreaterThan(beforeWake - 0.25);
  await page.clock.runFor(650);
  expect(await visibleGatherCount(page)).toBeGreaterThanOrEqual(3);
});

test("a quiet focused input can sleep; typing and submitting immediately take over", async ({
  page,
}) => {
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  const input = page.getByRole("combobox");
  await input.fill("Projects");
  await expect(svgOf(page)).toHaveAttribute("data-state", "listening");
  await page.clock.fastForward(60_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
  await page.keyboard.press("Shift");
  await expect(svgOf(page)).toHaveAttribute("data-state", "spawning");
  await input.press("Enter");
  await expect(svgOf(page)).toHaveAttribute("data-state", "writing");
  await page.clock.fastForward(1_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "writing");
  await page.clock.fastForward(3_000);
  await expect(page.getByTestId("answer").getByRole("link")).toHaveCount(4);
  await expect(
    page
      .getByTestId("answer")
      .getByRole("article", { name: "Xianyu AI Engineering" }),
  ).toContainText("Internship · Xianyu");
});

test("touch or click wakes without adding a special Bot gesture; a topic still answers", async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  await page.clock.fastForward(60_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
  if (isMobile) await page.touchscreen.tap(8, 80);
  else await page.mouse.click(8, 80);
  await expect(svgOf(page)).toHaveAttribute("data-state", "spawning");
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(svgOf(page)).toHaveAttribute("data-state", "writing");
});

test("hiding cancels sleep and its deadline; coming back starts a fresh minute", async ({
  page,
}) => {
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  await page.clock.fastForward(60_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
  await setHidden(page, true);
  await expect(svgOf(page)).toHaveAttribute("data-state", "idle");
  await page.clock.fastForward(120_000);
  await expect(svgOf(page)).toHaveAttribute("data-state", "idle");
  await setHidden(page, false);
  await page.clock.fastForward(59_000);
  await expect(svgOf(page)).not.toHaveAttribute("data-state", "powering-down");
  await page.clock.fastForward(1_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
});

test("reduced motion holds a static sleeping face and restores it immediately on activity", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  await page.clock.fastForward(60_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
  await page.clock.runFor(100);
  const sleeping = await svgOf(page).innerHTML();
  await page.clock.runFor(500);
  expect(await svgOf(page).innerHTML()).toBe(sleeping);
  await page.keyboard.press("Shift");
  await expect(svgOf(page)).toHaveAttribute("data-state", "idle");
});

test("leaving home discards the old sleep timer", async ({ page }) => {
  await page.clock.install();
  await openIdle(page);
  await page.keyboard.press("Shift");
  await page.clock.fastForward(50_000);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Notes", exact: true })
    .click();
  await page.clock.fastForward(120_000);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(svgOf(page)).toHaveAttribute("data-state", "idle");
  await page.clock.fastForward(59_000);
  await expect(svgOf(page)).not.toHaveAttribute("data-state", "powering-down");
  await page.clock.fastForward(1_100);
  await expect(svgOf(page)).toHaveAttribute("data-state", "powering-down");
});
