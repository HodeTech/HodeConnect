// Local single-user console. Only the fixed, reviewed staging route is supported.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { rmSync, existsSync, linkSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { createExplorer } from "../../dist/scripts/explorer/server.js";
import { randomToken } from "../../dist/src/access/registry.js";
import {
  state,
  checkAWS,
  sandboxReady,
  sessions,
  reviewWindow,
} from "./aws.mjs";
import { controller, database } from "./database.mjs";
import {
  runtime,
  settings,
  sessionFolder,
  recoverLocalState,
} from "./setup.mjs";

process.umask(0o077);
const done = Promise.withResolvers();
const children = [];
let renewal = Promise.resolve(),
  dir,
  gate,
  explorer,
  expiry,
  watch,
  closing = false;
let stage =
  "Özel test profili ve inceleme özeti gerekli. docs/runbooks/amazon.md";
function stop(code = 0) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  done.resolve();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop());
function launch(file, env, critical = true) {
  const child = spawn(process.execPath, [file], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env,
  });
  const exited = once(child, "exit").catch(() => []);
  children.push({ child, exited });
  exited.then(() => {
    if (!closing) {
      console.error(
        critical
          ? "Servis kapandı. Gönderim durduruluyor."
          : "Personel paneli kapandı.",
      );
      if (critical) stop(1);
    }
  });
  return child;
}
async function startup(child, expected) {
  const controller = new AbortController();
  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(20000),
  ]);
  let message;
  try {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error("Child exited");
    [message] = await Promise.race([
      once(child, "message", { signal }),
      once(child, "exit", { signal }).then(() => {
        throw new Error("Child exited");
      }),
    ]);
  } finally {
    controller.abort();
  }
  if (message.event !== expected || closing)
    throw new Error("Startup interrupted");
}
async function openSessions(application, bindings) {
  try {
    return await sessions(application, bindings);
  } catch (error) {
    if (error.message?.startsWith("AWS ")) stage = error.message;
    throw error;
  }
}
async function start() {
  const check = process.argv[2] === "--check";
  if (process.argv.length !== (check ? 3 : 2))
    throw new Error("Startup interrupted");
  const { app: application, pin, bindings } = settings(state, process.env);
  stage = "Önceki oturumu ve bekleyen personel denetim kayıtlarını inceleyin.";
  if (!check) recoverLocalState(state);
  stage =
    "AWS oturumunu pnpm sandbox:login ile yenileyin ve test izinlerini kontrol edin.";
  const checkedAt = performance.now();
  const roles = await openSessions(application, bindings);
  if (check) {
    console.log(
      "AWS · Profil, SES ve kuyruk kontrolleri geçti. İki geçici oturum alındı. Etkin IAM izinlerini ve KMS politikasını ayrıca doğrulayın. İleti gönderilmedi.",
    );
    return;
  }
  if (closing) return;
  const { until } = roles;
  stage =
    "Kalıcı test defteri açılamadı. Docker ve yerel kayıtların bütünlüğünü kontrol edin.";
  const db = await database(state, pin);
  dir = sessionFolder(state, "session-");
  const { app, tls, profile, token, file, env } = runtime(
    dir,
    application,
    db,
    until,
  );
  gate = await controller(db, app, until);
  if (closing) return;
  const { epoch } = gate;
  stage =
    "Özel API başlatılamadı. 3200 portunu ve rol izinlerini kontrol edin.";
  const api = launch("dist/src/main.js", env("api", epoch));
  await startup(api, "listening");
  stage =
    "SQS geri bildirimi hazır değil. Test kuyruğunu ve bekleyen olayları kontrol edin.";
  launch("dist/src/main.js", { ...env("intake", epoch), ...roles.intake });
  for (let i = 0; i < 100 && !closing; i++) {
    if (await gate.healthy()) break;
    await pause(250);
  }
  if (closing) return;
  await gate.renew();
  stage = "Gönderim işçisi başlatılamadı.";
  const worker = launch("dist/src/main.js", {
    ...env("worker", epoch),
    ...roles.worker,
  });
  await startup(worker, "ready");
  let pending = false;
  worker.on("message", (message) => {
    if (message.event === "settled") pending = false;
  });
  const session = randomToken();
  let currentlyVerified = roles.verified,
    lastCheck = checkedAt;
  stage = "Konsol açılamadı. 3201 portunu kontrol edin.";
  explorer = createExplorer(app, token, 3200, {
    tls,
    session,
    profile,
    canonical: roles.canonical,
    verified: (address) =>
      roles.verified(address) && currentlyVerified(address),
    ready: async () =>
      !closing &&
      !pending &&
      (await sandboxReady().catch(() => false)) &&
      !pending &&
      (await gate.ready()) &&
      !closing &&
      reviewWindow(lastCheck).fresh,
    dispatch(id) {
      if (closing || pending || !worker.connected)
        throw new Error("Startup interrupted");
      pending = true;
      worker.send(id, (error) => {
        if (error) stop(1);
      });
    },
  });
  explorer.listen(3201, "127.0.0.1");
  await once(explorer, "listening");
  if (closing) return;
  expiry = setTimeout(() => stop(), Math.max(0, until - Date.now()));
  // A slow launch must not expose a console backed by stale approval.
  if (reviewWindow(lastCheck).delay === 0) await renew();
  else schedule();
  if (closing) return;
  const staff = launch(
    "dist/scripts/staff/main.js",
    { PATH: process.env.PATH },
    false,
  );
  staff.send({
    dir,
    file,
    amazon: { profile, until },
    reader: db.connection("hm_reports"),
    operator: db.connection("hm_operator"),
  });
  console.log(
    "Amazon SES · Gerçek test gönderimi · " +
      app.route.region +
      " · " +
      app.from.alerts +
      " · " +
      app.capacity.application.day +
      " deneme / 24 saat",
  );
  console.log(
    "Geçici kişisel bağlantıyı paylaşmayın. SES’te doğrulanmış adresi to.address alanına girin.",
  );
  console.log("http://127.0.0.1:3201/#" + session);
  console.log(
    "Oturum sonu · " +
      new Date(until).toISOString() +
      " · Durdurmak için Ctrl+C",
  );
  function schedule() {
    watch = setTimeout(() => {
      renewal = renew();
    }, reviewWindow(lastCheck).delay);
  }
  async function renew() {
    try {
      const started = performance.now();
      currentlyVerified = (await checkAWS(app, bindings)).verified;
      lastCheck = started;
      if (closing) return;
      if (!reviewWindow(lastCheck).fresh) throw new Error("Stale AWS approval");
      await gate.renew();
      if (!reviewWindow(lastCheck).fresh) throw new Error("Stale AWS approval");
      if (!closing) schedule();
    } catch {
      console.error("AWS veya kuyruk kontrolü geçemedi. Gönderim durduruldu.");
      stop(1);
    }
  }
  await done.promise;
}
try {
  await start();
} catch {
  if (!closing) {
    console.error(stage);
    stop(1);
  }
} finally {
  closing = true;
  clearTimeout(expiry);
  clearTimeout(watch);
  explorer?.close();
  explorer?.closeAllConnections();
  try {
    await renewal;
    await gate?.close();
  } catch {
    console.error(
      "Kiralama kapanışı doğrulanamadı. Yeniden başlatmadan önce kontrol edin.",
    );
    process.exitCode = 1;
  }
  for (const { child } of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    if (child.connected) child.disconnect();
    else child.kill("SIGTERM");
  }
  const kill = setTimeout(() => {
    for (const { child } of children)
      if (child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
  }, 15000);
  await Promise.all(children.map((x) => x.exited));
  clearTimeout(kill);
  if (dir) {
    const audit = join(dir, "staff-audit");
    if (existsSync(audit))
      linkSync(
        audit,
        join(state, "audit-" + Date.now() + "-" + randomToken() + ".jsonl"),
      );
    rmSync(dir, { recursive: true, force: true });
  }
}
