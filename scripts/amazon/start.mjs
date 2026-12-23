// Local single-user console. Only the fixed, reviewed staging route is supported.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { mkdtempSync, rmSync, existsSync, renameSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { createExplorer } from "../../dist/scripts/explorer/server.js";
import { randomToken } from "../../dist/src/access/registry.js";
import { state, checkAWS, sessions } from "./aws.mjs";
import { controller, database } from "./database.mjs";
import { runtime, settings } from "./setup.mjs";

process.umask(0o077);
const done = Promise.withResolvers();
const children = [];
let dir,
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
  const [message] = await once(child, "message", {
    signal: AbortSignal.timeout(20000),
  });
  if (message.event !== expected || closing) throw Error();
}
async function start() {
  const check = process.argv[2] === "--check";
  if (process.argv.length !== (check ? 3 : 2)) throw Error();
  const { app: application, pin, bindings } = settings(state);
  stage =
    "AWS oturumunu pnpm dev:login ile yenileyin ve test izinlerini kontrol edin.";
  let roles;
  try {
    roles = await sessions(application, bindings);
  } catch (error) {
    if (error.message?.startsWith("AWS ")) stage = error.message;
    throw error;
  }
  if (check) {
    console.log(
      "AWS · Hesap, bölge, SES, test kuyruğu ve iki geçici rol doğrulandı. İleti gönderilmedi.",
    );
    return;
  }
  if (closing) return;
  const { until } = roles;
  stage =
    "Kalıcı test defteri açılamadı. Docker ve yerel kayıtların bütünlüğünü kontrol edin.";
  const db = await database(state, pin);
  dir = mkdtempSync(join(state, "session-"));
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
  let currentlyVerified = roles.verified;
  stage = "Konsol açılamadı. 3201 portunu kontrol edin.";
  explorer = createExplorer(app, token, 3200, {
    tls,
    session,
    profile,
    verified: (address) =>
      roles.verified(address) && currentlyVerified(address),
    ready: async () => !closing && !pending && (await gate.ready()),
    dispatch(id) {
      if (closing || pending || !worker.connected) throw Error();
      pending = true;
      worker.send(id, (error) => {
        if (error) stop(1);
      });
    },
  });
  explorer.listen(3201, "127.0.0.1");
  await once(explorer, "listening");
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
  expiry = setTimeout(() => stop(), Math.max(0, until - Date.now()));
  async function renew() {
    try {
      currentlyVerified = (await checkAWS(app, bindings)).verified;
      if (closing) return;
      await gate.renew();
      if (!closing) watch = setTimeout(renew, 75000);
    } catch {
      console.error("AWS veya kuyruk kontrolü geçemedi. Gönderim durduruldu.");
      stop(1);
    }
  }
  watch = setTimeout(renew, 75000);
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
      renameSync(audit, join(state, "audit-" + Date.now() + ".jsonl"));
    rmSync(dir, { recursive: true, force: true });
  }
}
