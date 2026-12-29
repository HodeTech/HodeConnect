// M1-01. Own the disposable session. Never attach to another running API.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";

const contract = JSON.parse(readFileSync("contracts/v2.openapi.json", "utf8"));
// The local console has no asset inspection service.
const byId = (a, b) => a.localeCompare(b, "en");
const operations = Object.entries(contract.paths)
  .filter(([path]) => !path.startsWith("/v2/assets"))
  .flatMap(([, route]) =>
    Object.values(route)
      .filter((item) => item["x-hodeconnect-console"])
      .map((item) => item.operationId),
  )
  .sort(byId);
const origin = "http://127.0.0.1:3101";
const executablePath = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((file) => existsSync(file));
assert(
  executablePath,
  "Install Chrome, Brave or Chromium for the console check",
);
const session = spawn(process.execPath, ["scripts/local.mjs", "demo-ui"], {
  stdio: ["ignore", "pipe", "inherit"],
});
const exit = once(session, "exit");
const lines = createInterface({ input: session.stdout });
const timeout = setTimeout(() => session.kill("SIGTERM"), 90000);
let browser;
try {
  let ready = false;
  for await (const line of lines)
    if (line === "HodeConnect API console · " + origin) {
      ready = true;
      break;
    }
  assert(ready, "Failed to start the disposable console");
  browser = await chromium.launch({ executablePath, headless: true });
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(10000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.clock.install();
    await page.goto(origin);
    await page.waitForSelector("#run:enabled");
    assert.deepEqual(
      (
        await page
          .locator("nav button")
          .evaluateAll((items) => items.map((item) => item.dataset.op))
      ).sort(byId),
      operations,
    );
    await page.click("#openGuide");
    await page.waitForSelector("#closeGuide:focus");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#guideBody:focus").count(), 1);
    const descriptions = await page
      .locator("#guideBody dl:last-of-type dd")
      .allTextContents();
    assert(descriptions.every((text) => text.trim().length > 0));
    assert(descriptions.some((text) => text.includes("Retry-After")));
    await page.keyboard.press("Escape");
    await page.waitForSelector("#guide", { state: "hidden" });
    await page.click('[data-op="extensions"]');
    await page.click("#run");
    await page.waitForSelector("#metrics .success");
    assert.deepEqual(JSON.parse(await page.textContent("#result")).batch, {
      maxItems: 8,
      maxBytes: 32768,
    });
    await page.click('[data-op="batch"]');
    const batch = JSON.parse(await page.inputValue("#json"));
    assert.ok(batch.items.every((x) => x.message.expiresAt));
    await page.fill("#json", '{"items":[]}');
    await page.click("#run");
    assert.ok(await page.isVisible("#json"));
    assert.match(await page.textContent("#alert"), /öğe ekleyin/);
    batch.items[1].message.to = [];
    await page.fill("#json", JSON.stringify(batch));
    await page.click("#scriptsTab");
    await page.fill("#before", '{"body.items.0.key":"{{uuid}}"}');
    await page.click("#run");
    assert.match(
      await page.textContent("#alert"),
      /anahtarlarını değiştiremez/,
    );
    await page.fill(
      "#before",
      '{"body.items.0.message.content.text":"{{uuid}}"}',
    );
    await page.click("#run");
    await page.waitForSelector("#actions .failed");
    assert.equal(await page.textContent("#status"), "1 / 2 kabul edildi");
    assert.deepEqual(
      JSON.parse(await page.textContent("#result")).results.map(
        (x) => x.status,
      ),
      [202, 422],
    );
    const pinned = await page.inputValue("#json");
    const firstResult = await page.textContent("#result");
    await Promise.all([
      page.waitForResponse((r) => r.url() === origin + "/v2/submissions/batch"),
      page.click("#run"),
    ]);
    await page.waitForSelector("#actions .failed");
    assert.equal(await page.inputValue("#json"), pinned);
    assert.deepEqual(
      JSON.parse(await page.textContent("#result")),
      JSON.parse(firstResult),
    );
    assert.match(await page.textContent("#actions"), /\/to/);
    await page.locator("#actions button").first().click();
    assert.equal(
      await page.evaluate(() => document.activeElement.textContent),
      "Tüm öğelere dön",
    );
    await page.keyboard.press("Enter");
    await page.locator("#actions .batch-key").nth(1).click();
    assert.equal(
      JSON.parse(await page.inputValue("#json")).key,
      batch.items[1].key,
    );
    await page.click('[data-op="batch"]');
    await page.waitForSelector("#actions .failed");
    for (const bad of [
      { index: 1, code: "unknown", status: 422 },
      { index: 1, status: 429, code: "quota_exceeded" },
      { index: 1, status: 422, code: "invalid_message", receipt: null },
    ]) {
      await page.route(
        origin + "/v2/submissions/batch",
        (route) =>
          route.fulfill({
            json: { results: [JSON.parse(firstResult).results[0], bad] },
          }),
        { times: 1 },
      );
      await page.click("#run");
      await page.waitForSelector("#metrics .failed");
      assert.equal(await page.textContent("#connection"), "Bağlı");
      assert.equal(await page.textContent("#status"), "Yanıt doğrulanamadı");
    }
    await page.route(
      origin + "/v2/submissions/batch",
      (route) =>
        route.fulfill({
          json: { results: JSON.parse(firstResult).results.slice(0, 1) },
        }),
      { times: 1 },
    );
    await Promise.all([
      page.waitForResponse(origin + "/v2/submissions/batch"),
      page.click("#run"),
    ]);
    await page.waitForFunction(
      () =>
        document.querySelector("#run:enabled") &&
        JSON.parse(document.getElementById("result").textContent).results
          .length === 1,
    );
    assert.match(await page.textContent("#alert"), /Sonuç belirsiz/);
    assert.equal(await page.inputValue("#json"), pinned);
    assert.equal(await page.locator("#actions .batch-key").count(), 2);
    assert.equal(
      await page.locator("#actions .batch-key").last().getAttribute("title"),
      batch.items[1].key,
    );
    assert.equal(
      await page
        .locator("#history .history-item")
        .first()
        .locator(".failed")
        .count(),
      1,
    );
    assert.ok(
      await page.evaluate(
        () =>
          !window.dispatchEvent(
            new Event("beforeunload", { cancelable: true }),
          ),
      ),
    );
    await page.click('[data-op="extensions"]');
    await page.click('[data-op="batch"]');
    assert.match(await page.textContent("#alert"), /Sonuç belirsiz/);
    await page.fill(
      "#json",
      JSON.stringify({ ...batch, items: [batch.items[0]] }),
    );
    await page.click("#run");
    assert.equal(await page.inputValue("#json"), pinned);
    await page.click("#run");
    await page.waitForSelector("#metrics .success");
    assert.doesNotMatch(await page.textContent("#alert"), /Sonuç belirsiz/);
    await checkLostBatch(
      page,
      pinned,
      batch.items.map((item) => item.key),
    );
    const full = Array.from({ length: 8 }, (_, i) => ({
      ...batch.items[0],
      key: "k".repeat(95) + i,
    }));
    await page.fill("#json", JSON.stringify({ items: full }));
    await page.click('[data-op="extensions"]');
    await page.click('[data-op="batch"]');
    assert.equal(await page.locator("#actions button").count(), 0);
    assert.equal(await page.isVisible("#result"), false);
    await page.route(
      origin + "/v2/submissions/batch",
      (route) =>
        route.fulfill({
          json: {
            results: full.map((_, index) => ({
              index,
              status: 429,
              code: "quota_exceeded",
              retryAfter: 11,
            })),
          },
        }),
      { times: 1 },
    );
    await page.click("#run");
    await page.waitForSelector("#actions .failed");
    assert.match(await page.textContent("#actions"), /11 sn/);
    assert.equal(await page.locator("#actions .batch-key").count(), 8);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Batch overflow at " + width,
    );
    await page.locator("#actions .batch-key").last().click();
    assert.equal(JSON.parse(await page.inputValue("#json")).key, full[7].key);
    await page.click('[data-op="validate"]');
    await page.click("#run");
    await page.waitForSelector("#metrics .success");
    assert.equal(JSON.parse(await page.textContent("#result")).valid, true);
    await page.click('[data-op="submit"]');
    await page.selectOption("#example", "copies");
    const payload = JSON.parse(await page.inputValue("#json"));
    assert(
      payload.to.length === 1 &&
        payload.cc.length === 1 &&
        payload.bcc.length === 1,
    );
    // A validation failure must stop before transport and leave the draft editable.
    const intent = await page.inputValue("#intent");
    let sent = 0;
    page.on("request", (req) => {
      if (req.url() === origin + "/v2/messages") sent++;
    });
    await page.click('[data-view="headers"]');
    await page.fill("#intent", "short");
    await page.click("#run");
    assert.match(await page.textContent("#alert"), /Anahtar 16/);
    assert.equal(sent, 0);
    assert.deepEqual(JSON.parse(await page.inputValue("#json")), payload);
    await page.fill("#intent", intent);
    await page.click("#scriptsTab");
    await page.click("#afterExample");
    await page.click("#beforeExample");
    await page.click("#paramTab");
    await page.route(
      origin + "/v2/messages",
      (route) =>
        route.fulfill({ status: 502, json: { code: "demo_unavailable" } }),
      { times: 1 },
    );
    await page.click("#run");
    await page.waitForSelector("#metrics .failed");
    const fields = async () =>
      Promise.all(
        ["#example", "#intent", "#json"].map((id) => page.inputValue(id)),
      );
    const original = await fields();
    let asked = false;
    page.once("dialog", (d) => {
      asked = true;
      return d.dismiss();
    });
    await page.selectOption("#example", "html");
    assert(asked);
    assert.deepEqual(await fields(), original);
    await page.click("#run");
    await page.waitForSelector("#actions select");
    assert.deepEqual(await fields(), original);
    const result = JSON.parse(await page.textContent("#result"));
    assert.equal(
      await page.inputValue("#messageId"),
      result.recipients[0].messageId,
    );
    assert.equal(result.recipients.filter((r) => r.role === "bcc").length, 1);
    assert.equal(sent, 2, "One simulated 502 followed by one sink submission");
    assert(!JSON.stringify(result).includes("@"));
    assert.match(await page.textContent("#variables"), new RegExp(result.id));
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
    await page.selectOption(
      "#actions select",
      result.recipients.find((r) => r.role === "bcc").messageId,
    );
    await page.getByText("Durumu sorgula", { exact: true }).click();
    await page.waitForSelector("#metrics .success");
    assert.equal(
      JSON.parse(await page.textContent("#result")).id,
      result.recipients.find((r) => r.role === "bcc").messageId,
    );
    assert.equal(await page.locator("output#metrics").count(), 1);
    await page.click('[data-view="meta"]');
    assert(JSON.parse(await page.textContent("#result"))["x-request-id"]);
    await page.click('[data-view="body"]');
    assert.equal(
      JSON.parse(await page.textContent("#result")).id,
      result.recipients.find((r) => r.role === "bcc").messageId,
    );
    assert.equal(
      await page.getByRole("region", { name: "Sunucu yanıtı" }).count(),
      1,
    );
    await page.focus("#copyResult");
    await page.keyboard.press("Tab");
    assert(
      await page.locator("#result:focus").count(),
      "Response pane must be keyboard reachable",
    );
    await page
      .locator("#actions")
      .getByText("Teslimat kanıtı", { exact: true })
      .click();
    await page.waitForSelector("#metrics .success");
    const delivery = JSON.parse(await page.textContent("#result"));
    assert.equal(
      delivery.id,
      result.recipients.find((r) => r.role === "bcc").messageId,
    );
    assert.equal(delivery.cancellationRequested, false);
    await page.click('[data-op="batch"]');
    await page.clock.fastForward(86400000);
    await page.waitForFunction(
      () => document.querySelector("#connection").textContent === "Çevrimdışı",
    );
    assert.match(
      await page.textContent("#alert"),
      /Oturum sona erdi.*pnpm demo:ui.*pnpm demo:portal.*yeniden başlat/,
    );
    assert.doesNotMatch(await page.textContent("#alert"), /Sonuç belirsiz/);
    assert.ok(await page.isDisabled("#run"));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "Console retry, rules, templates, copies, status and delivery evidence passed at",
      width,
    );
  }
} finally {
  clearTimeout(timeout);
  lines.close();
  session.kill("SIGTERM");
  await browser?.close();
  await exit;
}

async function checkLostBatch(page, pinned, keys) {
  const url = origin + "/v2/submissions/batch";
  const requests = [];
  const count = (req) => {
    if (req.url() === url) requests.push(req.method());
  };
  page.on("request", count);
  await page.route(url, (route) => route.abort(), { times: 1 });
  await page.click("#run");
  await page.waitForFunction(
    () => document.getElementById("status").textContent === "Bağlantı hatası",
  );
  await page.locator("#actions .batch-key").first().click();
  await page.click('[data-op="batch"]');
  assert.equal(await page.inputValue("#json"), pinned);
  assert.match(await page.textContent("#alert"), /Sonuç belirsiz/);
  assert.deepEqual(
    await page
      .locator("#actions .batch-key")
      .evaluateAll((buttons) => buttons.map((b) => b.title)),
    keys,
  );
  page.off("request", count);
  assert.deepEqual(requests, ["POST"]);
  await page.click("#run");
  await page.waitForSelector("#metrics .success");
}
