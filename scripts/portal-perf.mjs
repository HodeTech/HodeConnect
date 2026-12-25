// Synthetic application settings, section selection and language change, not field Web Vitals.
import assert from "node:assert/strict";
const alternate = { tr: "en", en: "tr" };
export async function measure(browser, origin, storageState) {
  const repetitions = process.argv.includes("--smoke") ? 3 : 30;
  function report(groups, width, lang) {
    for (const [group, rows] of Object.entries(groups)) {
      const p75 = (key) =>
        rows.map((r) => r[key]).sort((a, b) => a - b)[
          Math.ceil(repetitions * 0.75) - 1
        ];
      console.log(
        JSON.stringify({
          width,
          lang,
          group,
          repetitions,
          lcp: p75("lcp"),
          shift: p75("shift"),
          interaction: p75("interaction"),
          wizard: p75("wizard"),
        }),
      );
      assert(
        p75("lcp") > 0 &&
          p75("lcp") <= 2500 &&
          p75("shift") <= 0.1 &&
          p75("interaction") <= 200 &&
          p75("wizard") <= 2500,
        "Browser budget exceeded",
      );
    }
  }
  async function sample(width, lang) {
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      storageState,
      viewport: { width, height: 900 },
    });
    try {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 100,
        downloadThroughput: 1250000,
        uploadThroughput: 1250000,
      });
      await page.addInitScript((language) => {
        sessionStorage.setItem("hc-language", language);
        const sample = (window.sample = { lcp: 0, shift: 0, interaction: 0 });
        for (const type of [
          "largest-contentful-paint",
          "layout-shift",
          "event",
        ]) {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              if (type === "largest-contentful-paint") sample.lcp = e.startTime;
              if (type === "layout-shift" && !e.hadRecentInput)
                sample.shift += e.value;
              if (type === "event" && e.interactionId)
                sample.interaction = Math.max(sample.interaction, e.duration);
            }
          }).observe({ type, buffered: true, durationThreshold: 16 });
        }
      }, lang);
      const groups = { cold: [], repeat: [] };
      for (let i = 0; i < repetitions; i++) {
        for (const group of Object.keys(groups)) {
          await cdp.send("Network.setCacheDisabled", {
            cacheDisabled: group === "cold",
          });
          await page.goto(origin + "/?view=applications");
          await page.locator(".app-summary").waitFor({ timeout: 8000 });
          await page.waitForSelector("body:not([aria-busy])");
          assert.equal(await page.locator("html").getAttribute("lang"), lang);
          const menu = page.locator("select.application-section");
          if (await menu.isVisible()) await menu.selectOption("keys");
          else
            await page
              .getByRole("button", {
                name: lang === "tr" ? "API anahtarları" : "API keys",
                exact: true,
              })
              .click();
          await page.waitForSelector("body:not([aria-busy])");
          const started = performance.now();
          await page
            .getByRole("button", {
              name: lang === "tr" ? "Ayarları düzenle" : "Edit settings",
              exact: true,
            })
            .click();
          await page.locator(".app-form").waitFor({ timeout: 8000 });
          const wizard = performance.now() - started;
          await page.waitForSelector("body:not([aria-busy])");
          await page.locator("#language").click();
          await page.waitForSelector("body:not([aria-busy])");
          assert.equal(
            await page.locator("html").getAttribute("lang"),
            alternate[lang],
          );
          await page.waitForFunction(() => window.sample.lcp > 0);
          await page.waitForTimeout(120);
          const data = await page.evaluate(() => window.sample);
          groups[group].push({ ...data, wizard });
        }
      }
      report(groups, width, lang);
    } finally {
      await page.close();
    }
  }
  for (const lang of ["tr", "en"])
    await Promise.all([390, 768, 1440].map((width) => sample(width, lang)));
}
