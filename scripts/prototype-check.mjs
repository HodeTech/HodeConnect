// M2-09. Use the same pinned browser driver as the local API console.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const executablePath = [
  process.env.CHROMIUM_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((file) => file && existsSync(file));
assert(executablePath, "Chrome, Chromium or Brave required");
const browser = await chromium.launch({ executablePath });
try {
  const errors = [];
  const page = await browser.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.name));
  page.on("requestfailed", () => errors.push("request failed"));
  page.on("request", (r) => {
    if (!r.url().startsWith("file:")) errors.push("unexpected network");
  });
  await page.goto(new URL("../prototype/index.html", import.meta.url).href);
  assert.deepEqual(await page.locator(".value").allTextContents(), [
    "6.300",
    "6.256",
    "%99,2",
    "$1,131",
  ]);
  assert((await page.locator(".bar").first().boundingBox()).height > 0);
  await page.click('[data-day="0"]');
  assert.match(await page.innerText("#dayDetail"), /15 Ara/);
  await page.click('[data-app="0"]');
  assert.equal(await page.inputValue("#app"), "0");
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.equal(await page.locator("#title:focus").count(), 1);
  await page.click('[data-go="review"]');
  assert.equal(await page.locator("#title:focus").count(), 1);
  assert.equal(await page.locator("tbody tr").count(), 2);
  await page.selectOption("#app", "3");
  assert.match(await page.innerText("#view"), /açık inceleme yok/);
  let count = 0;
  for (const width of [320, 390, 640, 641, 650, 810, 811, 820, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    for (const app of ["all", "0"]) {
      await page.selectOption("#app", app);
      for (const days of [1, 7, 30]) {
        await page.selectOption("#days", String(days));
        for (const view of ["apps", "routes", "review", "summary"]) {
          await page.click('[data-page="' + view + '"]');
          assert.equal(
            await page
              .locator('nav [aria-current="page"]')
              .getAttribute("data-page"),
            view,
          );
          assert(
            (await page.evaluate(() => document.documentElement.scrollWidth)) <=
              width,
            [width, days, view].join("/"),
          );
          if (view === "summary") {
            assert.equal(await page.locator("[data-day]").count(), days);
            assert.equal(await page.getByRole("columnheader").count(), 6);
            assert(
              await page
                .locator("[data-day]")
                .evaluateAll((nodes) =>
                  nodes.every(
                    (b) => b.offsetWidth >= 24 && b.offsetHeight >= 24,
                  ),
                ),
            );
            assert.equal(await page.locator('.day[tabindex="0"]').count(), 1);
          }
          count++;
        }
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 820 });
  await page.locator('.day[tabindex="0"]').press("Home");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(".day:focus").getAttribute("data-day"), "1");
  assert.equal(
    await page.locator(".day:focus").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page
      .locator(".day:focus")
      .evaluate((b) => getComputedStyle(b).outlineColor),
    "rgb(22, 75, 135)",
  );
  await page.keyboard.press("End");
  assert.equal(await page.locator(".day:focus").getAttribute("data-day"), "29");
  assert.deepEqual(errors, []);
  console.log(
    count,
    "offline layouts, focus, chart keys, targets, table headers and totals passed",
  );
} finally {
  await browser.close();
}
