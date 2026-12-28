import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  readFileSync,
  existsSync,
  renameSync,
  mkdirSync,
  rmdirSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";
import { TOTP, Secret } from "otpauth";
import { randomUUID } from "node:crypto";
const origin = "http://127.0.0.1:3102";
const executablePath = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find(existsSync);
assert(executablePath);
const demo = spawn(
  process.execPath,
  ["scripts/local.mjs", "staff-regression"],
  {
    stdio: ["ignore", "pipe", "inherit", "ipc"],
  },
);
const exited = once(demo, "exit");
const stop = setTimeout(() => demo.kill("SIGTERM"), 120000);
let browser;
try {
  let file,
    ready = false;
  for await (const line of createInterface({ input: demo.stdout })) {
    if (line.startsWith("Demo login"))
      file = line
        .slice(line.indexOf("'") + 1, line.lastIndexOf("'"))
        .replaceAll(String.raw`'\''`, "'");
    if (line === "HodeConnect staff · " + origin) {
      ready = true;
      break;
    }
  }
  assert(ready && file, "Panel startup failed");
  const users = JSON.parse(readFileSync(file, "utf8"));
  const dir = dirname(file);
  browser = await chromium.launch({ executablePath, headless: true });
  const errors = [];
  async function login(actor, width) {
    const page = await browser.newPage({ viewport: { width, height: 940 } });
    page.setDefaultTimeout(6000);
    if (["editor", "support"].includes(actor)) await page.clock.install();
    page.on("pageerror", (e) => errors.push(e.name));
    page.on("response", (r) => {
      if (r.status() >= 400)
        console.log(actor, r.status(), new URL(r.url()).pathname);
    });
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin);
    const user = users.find((x) => x.actor === actor);
    const otp = new TOTP({ secret: Secret.fromBase32(user.secret) });
    await page.fill("[name=actor]", actor);
    await page.fill("[name=password]", user.password);
    const remaining = otp.remaining();
    if (remaining < 3500)
      await new Promise((r) => setTimeout(r, remaining + 100));
    await page.fill("[name=code]", otp.generate());
    await page.press("[name=code]", "Enter");
    await page.waitForSelector("#view h1");
    return page;
  }
  const scope = "hodetech/sample/backend/development";
  async function layout(page) {
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "Horizontal overflow",
    );
  }
  const ops = await login("operations", 1440);
  await layout(ops);
  assert.ok((await ops.locator("aside nav svg").count()) === 3);
  assert.equal(await ops.locator("aside #foot").isVisible(), true);
  await ops.locator("details.breakdown summary").click();
  await ops.getByText("Başarısız", { exact: true }).waitFor();
  await ops.locator("details.breakdown summary").click();
  if (process.env.HC_SHOTS)
    await ops.screenshot({ path: ".local/mail-report.png" });
  await ops.setViewportSize({ width: 320, height: 900 });
  await layout(ops);
  await ops.setViewportSize({ width: 1440, height: 940 });
  assert.match(await ops.innerText("#view"), /Veri anı/);
  for (const days of [1, 30]) {
    const prior = await ops.locator("#view p").first().innerText();
    await ops.selectOption("#view select", String(days));
    await ops.waitForFunction(
      (old) => document.querySelector("#view p")?.textContent !== old,
      prior,
    );
    assert.equal(await ops.inputValue("#view select"), String(days));
  }
  assert.match(await ops.innerText("#view"), /Bu dönemde mesaj yok/);
  const b = JSON.parse(
    readFileSync("contracts/examples/incident.json", "utf8"),
  );
  b.expiresAt = new Date(Date.now() + 300000).toISOString().split(".")[0] + "Z";
  const submit = await fetch("http://127.0.0.1:3100/v1/messages", {
    method: "POST",
    headers: {
      authorization: "Bearer " + readFileSync(join(dir, "token"), "utf8"),
      "content-type": "application/json",
      "idempotency-key": randomUUID(),
    },
    body: JSON.stringify(b),
  });
  assert.equal(submit.status, 202);
  const { id } = await submit.json();
  const support = await login("support", 320);
  await support.fill("#view input", "invalid");
  await support.press("#view input", "Enter");
  await support.locator('#view input[aria-invalid="true"]').waitFor();
  await support.fill("#view input", id);
  await support.press("#view input", "Enter");
  await support.waitForSelector("#view h2");
  assert(!(await support.innerText("#view")).includes(b.to.address));
  assert.equal(await support.innerText("#view code"), id);
  await layout(support);
  await support.getByText("Teslimat geçmişi").waitFor();
  if (process.env.HC_SHOTS)
    await support.screenshot({
      path: ".local/mail-detail.png",
      fullPage: true,
    });
  const anotherId = "msg_" + "A".repeat(24);
  await support.fill("#view input", anotherId);
  assert.equal(await support.locator("#view h2").count(), 0);
  const missing = support.waitForResponse(origin + "/command");
  await support.press("#view input", "Enter");
  assert.equal((await missing).status(), 404);
  await support.waitForSelector("#notice:not([hidden])");
  const delayed = Promise.withResolvers();
  const waiting = Promise.withResolvers();
  await support.route(
    origin + "/command",
    async (route) => {
      waiting.resolve();
      await delayed.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await support.fill("#view input", id);
  await support.press("#view input", "Enter");
  await waiting.promise;
  await support.fill("#view input", anotherId);
  delayed.resolve();
  await support.waitForSelector("body:not([aria-busy=true])");
  assert.equal(await support.locator("#view h2").count(), 0);
  await support.click("#language");
  await support.getByText("Trace a message").waitFor();
  const held = Promise.withResolvers(),
    respond = Promise.withResolvers();
  await support.route(
    origin + "/command",
    async (route) => {
      held.resolve();
      await respond.promise;
      await route.fulfill({ status: 401, json: {} }).catch(() => {});
    },
    { times: 1 },
  );
  await support.fill("#view input", id);
  await support.press("#view input", "Enter");
  await held.promise;
  assert(await support.isDisabled("#logout"));
  await support.clock.fastForward(16 * 60 * 1000);
  await support.waitForSelector("#login");
  await support.fill("[name=actor]", "support");
  respond.resolve();
  await support.waitForSelector("#login button:enabled");
  assert.equal(await support.inputValue("[name=actor]"), "support");
  const invoices = join(dir, "staff-audit.invoices");
  writeFileSync(invoices, "[{}]", { mode: 0o600 });
  const finance = await login("finance", 390);
  await finance.getByText(/Fatura dosyası okunamadı/).waitFor();
  // Include both possible days when the browser test spans UTC midnight.
  const today = new Date().setUTCHours(0, 0, 0, 0);
  writeFileSync(
    invoices,
    JSON.stringify(
      [0, 1].map((offset) => ({
        scope,
        start: new Date(today + offset * 86400000).toISOString(),
        end: new Date(today + (offset + 1) * 86400000).toISOString(),
        currency: "EUR",
        revision: 1,
        total: 1234567,
        adjustment: -1,
      })),
    ),
  );
  await finance.selectOption("#view select", "1");
  await finance.getByText("1,234567", { exact: true }).waitFor();
  await finance.getByText("−0,000001", { exact: true }).waitFor();
  for (const group of [".balance-line", ".invoice"])
    await finance
      .locator(group)
      .filter({ hasText: "EUR" })
      .getByText("1,234568", { exact: true })
      .waitFor();
  await finance.getByText("Farkı inceleyin", { exact: true }).waitFor();
  await finance.getByRole("button", { name: "Eşleşti", exact: true }).click();
  assert.equal(await finance.locator(".invoice:visible").count(), 0);
  assert(await finance.getByRole("button", { name: "CSV indir" }).isDisabled());
  await finance.getByRole("button", { name: "Fark var", exact: true }).click();
  const csv = finance.waitForEvent("download");
  await finance.getByText("CSV indir").click();
  const output = readFileSync(await (await csv).path(), "utf8");
  assert.equal(
    output.trim().split(/\r?\n/).length,
    1 + (await finance.locator(".invoice:visible").count()),
  );
  await finance.getByRole("button", { name: "Tümü", exact: true }).click();
  assert(
    output.includes(scope + ",") &&
      output.includes("1234567,-1,1234568") &&
      !output.includes("msg_"),
  );
  if (process.env.HC_SHOTS)
    await finance.screenshot({
      path: ".local/mail-finance.png",
      fullPage: true,
    });
  unlinkSync(invoices);
  await layout(finance);
  assert.equal(await finance.locator("nav button").count(), 1);
  const page = await login("editor", 1440);
  const search = page.getByRole("searchbox", { name: "Şablon ara" });
  await search.fill("nonexistent");
  await page.getByText("Eşleşme yok.").waitFor();
  await search.fill("ALERTS");
  assert.equal(await page.locator("#list button").count(), 1);
  await search.fill("");
  if (process.env.HC_SHOTS)
    await page.screenshot({ path: ".local/mail-templates.png" });
  const click = async (label) =>
    page.getByRole("button", { name: label, exact: true }).click();
  const confirm = async (p = page) => {
    await p.fill("dialog input[name=scope]", scope);
    await p.fill("dialog input[name=reason]", "LAB-123");
    await p.click("dialog .primary");
  };
  const readyForNext = () => page.waitForSelector("body:not([aria-busy=true])");
  for (const [source, parameter, placeholder] of [
    ["accounts", "validMinutes", "code"],
    ["billing", "accountPage", "billingUrl"],
  ]) {
    await page
      .locator("#list button")
      .filter({ hasText: "sample-" + source + "-1" })
      .click();
    await readyForNext();
    await page.locator(".docs-panel > summary").click();
    const previewFields = await page.locator("#view code").allTextContents();
    assert(previewFields.includes(parameter));
    assert(!previewFields.join("").includes("{{" + parameter + "}}"));
    assert(previewFields.join("").includes("{{" + placeholder + "}}"));
    if (source === "billing")
      assert((await page.innerText("#view")).includes("= billing"));
    await click("Önizle");
    await page.waitForSelector("iframe");
    await readyForNext();
    const content = page.frameLocator("iframe");
    await content.locator("body strong").waitFor();
    assert.equal(await content.locator("a,script,img,form").count(), 0);
  }
  await page
    .locator("#list button")
    .filter({ hasText: "sample-alerts-1" })
    .click();
  await page.waitForSelector("[data-field='copy.tr-TR.body']");
  await readyForNext();
  await click("Bu kaynaktan yeni şablon");
  await page.fill("[data-field=id]", "custom.downtime");
  const tr = "[data-field='copy.tr-TR.subject']";
  const body = page.getByRole("textbox", { name: "Gövde · en-US" });
  await click("English · US");
  const oldBody = await body.inputValue();
  await body.fill("");
  await click("Taslak oluştur");
  await readyForNext();
  assert(await body.evaluate((el) => el === document.activeElement));
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(
    await body.getAttribute("aria-describedby"),
    "error-copy.en-US.body",
  );
  await body.fill(oldBody);
  assert.equal(await body.getAttribute("aria-invalid"), null);
  await page.locator(".locale-tabs").getByText("Türkçe").click();
  await page.fill(tr, "http://example.org");
  await click("Önizle");
  await readyForNext();
  assert.equal(await page.getAttribute(tr, "aria-invalid"), "true");
  assert.equal(
    await page.getAttribute(tr, "aria-describedby"),
    "error-copy.tr-TR.subject",
  );
  await page.fill(tr, "Yeni durum");
  const previewLocale = page.getByLabel("Önizleme dili");
  await previewLocale.selectOption("en-US");
  await click("Önizle");
  const frame = page.frameLocator("iframe");
  await frame.locator('[lang="en-US"]').waitFor();
  assert((await frame.locator("body").innerText()).includes("Sample API"));
  await readyForNext();
  await previewLocale.selectOption("tr-TR");
  assert.equal(await page.locator("iframe").count(), 0);
  await click("Önizle");
  await page.waitForSelector("iframe");
  assert.equal(await page.getAttribute("iframe", "sandbox"), "");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 940 });
    await layout(page);
    await page.locator("iframe").scrollIntoViewIfNeeded();
    await frame.locator('[lang="tr-TR"]').waitFor();
    assert((await frame.locator("body").innerText()).includes("Sample API"));
    assert(
      await frame
        .locator("body")
        .evaluate(
          (el) =>
            el.scrollWidth <= el.ownerDocument.documentElement.clientWidth,
        ),
    );
    await page
      .locator("iframe")
      .screenshot({ path: ".local/staff-preview-" + width + ".png" });
    await page.screenshot({
      path: ".local/staff-" + width + ".png",
      fullPage: true,
    });
  }
  await page.route(
    origin + "/command",
    (route) =>
      route.request().postDataJSON().action === "list"
        ? route.fulfill({ status: 503, json: {} })
        : route.continue(),
    { times: 2 },
  );
  await click("Taslak oluştur");
  await confirm();
  await readyForNext();
  await page.getByText(/İşlem kaydedildi. custom.downtime/).waitFor();
  await click("Listeyi yenile");
  await readyForNext();
  await page
    .getByRole("heading", { name: "custom.downtime", exact: true })
    .waitFor();
  await click("Yayınla / geri dön");
  await confirm();
  await readyForNext();
  const remote =
    "http://127.0.0.1:3100/v1/template-library/custom.downtime/versions";
  const auth = {
    authorization:
      "Bearer " + readFileSync(join(dir, "template-token"), "utf8"),
    "x-hodeconnect-expected-scope": scope,
  };
  const original = await (await fetch(remote + "/1", { headers: auth })).json();
  original.definition.copy["tr-TR"].subject = "Başka bir kayıt";
  const update = await fetch(remote, {
    headers: { ...auth, "if-match": '"2"', "content-type": "application/json" },
    method: "POST",
    body: JSON.stringify({ copy: original.definition.copy }),
  });
  assert.equal(update.status, 200);
  await page.fill(tr, "Taslak v2");
  await click("Yeni sürüm kaydet");
  await confirm();
  await readyForNext();
  assert.equal(await page.inputValue(tr), "Taslak v2");
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Yeniden karşılaştır",
  );
  await click("Yeniden karşılaştır");
  await readyForNext();
  await page.getByText("Başka bir kayıt", { exact: true }).waitFor();
  await click("Yeni kayıt üzerine taslağımı kaydetmeye izin ver");
  await click("Yeni sürüm kaydet");
  await confirm();
  await readyForNext();
  await click("Yayındaki sürümle karşılaştır");
  await page.getByText("Yeni durum", { exact: true }).first().waitFor();
  await click("Yayınla / geri dön");
  await confirm();
  await readyForNext();
  await page.fill("input[type=number]", "1");
  await click("Yayınla / geri dön");
  await confirm();
  await readyForNext();
  await click("Kapat");
  await confirm();
  await readyForNext();
  await click("Sil");
  await confirm();
  await readyForNext();
  assert.equal(
    await page
      .locator("#list button")
      .filter({ hasText: "custom.downtime" })
      .count(),
    0,
  );
  await ops.route(
    origin + "/command",
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await ops.click("[data-name=controls]");
  await ops.getByText("Yeniden yükle").click();
  await ops.waitForSelector("body:not([aria-busy=true])");
  await ops.route(
    origin + "/command",
    async (route) => {
      const payload = route.request().postDataJSON();
      await route.continue({
        postData: JSON.stringify({ ...payload, revision: "1" }),
      });
    },
    { times: 1 },
  );
  await ops.getByRole("button", { name: "Gönderimi duraklat" }).click();
  await confirm(ops);
  await ops.waitForSelector("body:not([aria-busy=true])");
  await ops.getByText("Kayıtta etkin", { exact: true }).waitFor();
  await ops.getByText("Uygulama anahtarları", { exact: true }).waitFor();
  if (process.env.HC_SHOTS)
    await ops.screenshot({ path: ".local/mail-controls.png" });
  await ops.setViewportSize({ width: 320, height: 820 });
  await layout(ops);
  await ops.setViewportSize({ width: 1440, height: 940 });
  await ops.getByRole("button", { name: "Gönderimi duraklat" }).click();
  await confirm(ops);
  await ops.getByText("Duraklatıldı").waitFor();
  const log = readFileSync(join(dir, "staff-audit"), "utf8");
  assert(!log.includes("Taslak v2") && !log.includes(b.to.address));
  assert.equal(log.split('"applied"').length - 1, 8);
  const records = log
    .trim()
    .split("\n")
    .map((row) => JSON.parse(row));
  assert(records.every((r) => r.role === r.actor && r.scope === scope));
  assert(
    records.some(
      (r) => r.action === "create" && r.base && r.result === "applied",
    ),
  );
  assert(records.every((r) => r.reason === "LAB-123"));
  for (const item of records.filter((r) => r.result === "pending"))
    assert.equal(
      records.filter((r) => r.id === item.id && r.result !== "pending").length,
      1,
    );
  // Force a genuine journal I/O failure in this disposable instance.
  const audit = join(dir, "staff-audit");
  renameSync(audit, audit + ".saved");
  mkdirSync(audit);
  const revoke = async (status) => {
    await ops.getByRole("button", { name: "Yetkiyi kaldır" }).first().click();
    const response = ops.waitForResponse(origin + "/command");
    await confirm(ops);
    assert.equal((await response).status(), status);
    await ops.waitForSelector("body:not([aria-busy=true])");
  };
  try {
    await revoke(503);
  } finally {
    rmdirSync(audit);
    renameSync(audit + ".saved", audit);
  }
  await revoke(423);
  const independent = await fetch("http://127.0.0.1:3100/v1/messages/" + id, {
    headers: {
      authorization: "Bearer " + readFileSync(join(dir, "token"), "utf8"),
    },
  });
  assert.equal(independent.status, 200);
  assert.equal((await independent.json()).id, id);
  await page.clock.fastForward(13 * 60 * 1000);
  await page.waitForSelector("#expiry");
  await page.route(
    origin + "/logout",
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await page.click("#logout");
  await page.waitForSelector("#login");
  assert.equal(await page.innerText("#view"), "");
  await page.getByText(/çıkış doğrulanamadı/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Staff roles, keyboard, 320/390/1440, lifecycle, redaction and pause passed",
  );
} finally {
  clearTimeout(stop);
  await browser?.close();
  demo.kill("SIGTERM");
  await exited;
}
