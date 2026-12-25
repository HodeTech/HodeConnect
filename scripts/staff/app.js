import { shell } from "./shell.js";
import { tasks } from "./tasks.js";
import { library } from "./editor.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  note = $("#notice"),
  dialog = $("#confirm").parentElement;
let english = (() => {
    try {
      return localStorage.getItem("hc-demo-language") === "en";
    } catch {
      return false;
    }
  })(),
  session = "",
  user,
  timer,
  warning,
  busy = false,
  sessionEpoch = 0,
  pendingWrite = false,
  controller = new AbortController(),
  dirty = false,
  current;
const t = (tr, en) => (english ? en : tr);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function box(cls, ...items) {
  const d = el("div", undefined, cls);
  d.append(...items);
  return d;
}
function button(text, fn, cls) {
  const b = el("button", text, cls);
  b.type = "button";
  b.onclick = () => run(fn);
  return b;
}
function select(options, label, change) {
  const s = el("select");
  s.setAttribute("aria-label", label);
  for (const [value, title] of options) s.add(new Option(title, value));
  if (change) s.onchange = () => run(() => change(s.value));
  return s;
}
function notice(text, error = false) {
  note.hidden = !text;
  note.textContent = text;
  note.dataset.error = String(error);
  if (text) {
    note.focus();
    note.scrollIntoView({ block: "nearest" });
  }
}
function leave() {
  return (
    !dirty ||
    confirm(
      t("Kaydedilmemiş değişiklikler silinsin mi?", "Discard unsaved changes?"),
    )
  );
}
window.onbeforeunload = (e) => {
  if (dirty) e.preventDefault();
};
function clear() {
  sessionEpoch++;
  controller.abort();
  controller = new AbortController();
  flows = undefined;
  pendingWrite = false;
  setBusy(false);
  clearTimeout(timer);
  clearTimeout(warning);
  $("#expiry").hidden = true;
  user = null;
  session = "";
  dirty = false;
  current = null;
  if (dialog.open) dialog.close();
  $("#confirm").reset();
  for (const node of dialog.querySelectorAll("strong,p,h2"))
    node.textContent = "";
  $("#login").hidden = false;
  $("#logout").hidden = true;
  $("aside").hidden = true;
  $("#foot").replaceChildren();
  for (const id of ["#view", "nav", "#scope", "#identity"])
    $(id).replaceChildren();
  $("#login form").reset();
  $("#scope").className = "";
  $("#login input").focus();
}
function message(status) {
  const texts = {
    401: t(
      "Giriş bilgilerini ve yeni bir kodu kontrol edin. Oturum kapanmış olabilir.",
      "Check your credentials and use a fresh code. Your session may have expired.",
    ),
    403: t(
      "Bu işlem için erişiminiz yok.",
      "Access denied for this operation.",
    ),
    404: t("Kayıt bulunamadı.", "Record not found."),
    409: t(
      "İşlem durumla çakışıyor. Kimlik daha önce kullanılmış olabilir.",
      "Conflict. The name may already be reserved.",
    ),
    412: t(
      "Sürüm değişti. Metniniz korundu. Yeniden karşılaştırın.",
      "Revision changed. Your text is preserved. Compare again.",
    ),
    422: t(
      "Alanları ve gerekli belirteçleri kontrol edin.",
      "Check the fields and required placeholders.",
    ),
    423: t(
      "Yazma kapalı. İşlem geçmişini ve denetim kaydını kontrol edin.",
      "Writes are locked. Check history and audit.",
    ),
    429: t(
      "İstek sınırına ulaşıldı. Bir dakika sonra deneyin.",
      "Limit reached. Try again in one minute.",
    ),
  };
  return (
    texts[status] ??
    t(
      "Hizmete ulaşılamıyor. Değişiklik yaptıysanız tekrarlamadan önce geçmişi inceleyin.",
      "Service unavailable. Check history before retrying any change.",
    )
  );
}
async function post(path, data) {
  const epoch = sessionEpoch;
  const res = await fetch("/" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
    headers: {
      "X-Staff": "1",
      "Content-Type": "application/json",
      ...(session ? { authorization: "Bearer " + session } : {}),
    },
    body: JSON.stringify(data),
  });
  const payload = await res.json();
  if (epoch !== sessionEpoch) throw new Error("Stale staff session");
  if (!res.ok)
    throw Object.assign(new Error("Request failed"), {
      status: res.status,
      field: payload.field,
      action: data.action,
    });
  return payload;
}
async function command(action, fields = {}) {
  const mutation = [
    "stop",
    "probe",
    "certificate",
    "pause",
    "revoke",
    "create",
    "save",
    "publish",
    "disable",
    "delete",
  ].includes(action);
  const epoch = sessionEpoch;
  if (mutation) pendingWrite = true;
  try {
    return await post("command", { action, ...fields });
  } catch (e) {
    if (mutation && e.status === 401) e.uncertain = true;
    throw e;
  } finally {
    if (mutation && epoch === sessionEpoch) pendingWrite = false;
  }
}
function invalidField(field, text) {
  field.dispatchEvent(new Event("reveal"));
  let hint = document.getElementById("error-" + field.dataset.field);
  if (!hint) {
    hint = el("small", "", "field-error");
    hint.id = "error-" + field.dataset.field;
    (field.closest("label") ?? field).after(hint);
    field.addEventListener("input", () => {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      hint.hidden = true;
    });
  }
  hint.textContent = text;
  hint.hidden = false;
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", hint.id);
  field.focus();
}
function setBusy(value) {
  busy = value;
  $("#logout").disabled = value;
  $("#login form button").disabled = value;
  if (value) document.body.setAttribute("aria-busy", "true");
  else document.body.removeAttribute("aria-busy");
}
function sessionEnded(uncertain) {
  clear();
  notice(
    uncertain
      ? t(
          "Oturum kapandı. İşlem uygulanmış olabilir. Tekrarlamadan önce geçmişi ve denetim kaydını inceleyin.",
          "Session ended during a change. Check history and audit before retrying.",
        )
      : message(401),
    true,
  );
}
function showFailure(e) {
  if (e.status === 401 && session) {
    sessionEnded(e.uncertain);
    return;
  }
  let text = message(e.status);
  if (e.action === "find" && e.status === 422)
    text = t("Mesaj kimliğini kontrol edin.", "Check the message ID.");
  if (e.status === 409 && e.action !== "create")
    text = t(
      "Durum değişti. Güncel kaydı kontrol edin.",
      "State changed. Check the latest record.",
    );
  notice(text, true);
  const field = [...document.querySelectorAll("[data-field]")].find(
    (x) => x.dataset.field === e.field,
  );
  if (field) invalidField(field, field.dataset.hint ?? text);
  if (e.status === 412) $("#view [data-conflict] button")?.focus();
  if (!session) $("#login input").focus();
}
async function run(fn) {
  if (busy) return;
  const epoch = sessionEpoch;
  setBusy(true);
  notice("");
  try {
    await fn();
  } catch (e) {
    if (epoch === sessionEpoch) showFailure(e);
  } finally {
    if (epoch === sessionEpoch) setBusy(false);
  }
}
function confirmChange(title, info) {
  const form = $("#confirm");
  form.reset();
  $("#confirm h2").textContent = title;
  $("#confirm p").textContent = info;
  $("#confirm strong").textContent = user.scope;
  const [a, b] = form.querySelectorAll("label span");
  a.textContent = t(
    "Yukarıdaki kapsamı aynen yazın",
    "Type the exact scope shown above",
  );
  b.textContent = t("Gerekçe için iş kaydı", "Reason ticket");
  const [cancel, apply] = form.querySelectorAll("button");
  cancel.textContent = t("Vazgeç", "Cancel");
  apply.textContent = t("Onayla", "Confirm");
  cancel.onclick = () => dialog.close();
  const scope = form.elements.scope;
  scope.oninput = () => scope.setCustomValidity("");
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (scope.value !== user.scope) {
        scope.setCustomValidity(t("Kapsam eşleşmedi", "Scope mismatch"));
        scope.reportValidity();
        return;
      }
      resolve({ confirm: scope.value, reason: form.elements.reason.value });
      dialog.close();
    };
    dialog.showModal();
    cancel.focus();
  });
}
const ui = {
  t,
  box,
  button,
  el,
  select,
  run,
  command,
  notice,
  invalidField,
  confirmChange,
  leave,
  setDirty: (value) => (dirty = value),
};
const { render } = shell(ui);
let flows;
async function navigate(name) {
  if (!leave()) return;
  dirty = false;
  current = name;
  view.replaceChildren(el("p", t("Yükleniyor…", "Loading…")));
  for (const b of $("nav").children)
    b.setAttribute("aria-current", String(b.dataset.name === name));
  try {
    const next = await { ...flows, library: () => library(ui, user) }[name]();
    view.replaceChildren(next);
  } catch (e) {
    if (user)
      view.replaceChildren(
        box(
          "card",
          el("h1", t("Ekran yüklenemedi", "Unable to load view")),
          button(t("Yeniden yükle", "Reload"), () => navigate(name)),
        ),
      );
    throw e;
  }
  const h = view.querySelector("h1");
  if (h) {
    h.tabIndex = -1;
    h.focus();
  }
}
async function start() {
  flows = tasks(ui, view, user, navigate);
  const screens = {
    operations: ["report", "find", "controls"],
    support: ["find"],
    finance: ["finance"],
    editor: ["library"],
  }[user.role];
  const mode =
    user.environment === "staging"
      ? t("Amazon SES · Gerçek test", "Amazon SES · Live test")
      : t("Yerel deneme", "Local demo");
  render(
    { ...user, label: user.actor },
    screens,
    navigate,
    mode + " · " + new Date(user.until).toISOString().slice(11, 19) + " UTC",
  );
  $("#login").hidden = true;
  await navigate(current ?? screens[0]);
}
function labels() {
  document.documentElement.lang = english ? "en" : "tr";
  document.title = "HodeConnect · " + t("Operasyon", "Operations");
  $("#expiry").textContent = t(
    "Oturum iki dakika içinde kapanacak. Kaydedilmemiş değişiklikler silinir.",
    "Your session ends within two minutes. Unsaved edits will be cleared.",
  );
  $("#language").textContent = t("English", "Türkçe");
  $("#logout").textContent = t("Oturumu kapat", "Sign out");
  $("#login .eyebrow").textContent =
    location.port === "3202"
      ? "Amazon SES · Staging"
      : t("Yerel deneme", "Local demo");
  $("#login h1").textContent = t("Personel girişi", "Staff sign-in");
  $("#login p").textContent = t(
    location.port === "3202"
      ? "Amazon SES · Gerçek test ortamı. Terminalden geçici hesap ve tek kullanımlık kod alın."
      : "Yerel deneme için terminalden geçici hesap ve tek kullanımlık kod alın.",
    location.port === "3202"
      ? "Amazon SES · Live mailbox test. Get a temporary account and one-time code from the terminal."
      : "Use the terminal to get a temporary account and one-time code for this demo.",
  );
  const text = [
    t("Kullanıcı", "Username"),
    t("Parola", "Password"),
    t("Doğrulama kodu", "Verification code"),
  ];
  $("#login form button").textContent = t("Giriş yap", "Sign in");
  $("#login form")
    .querySelectorAll("label span")
    .forEach((span, i) => (span.textContent = text[i]));
}
labels();
$("#language").onclick = () =>
  run(async () => {
    if (!leave()) return;
    dirty = false;
    english = !english;
    try {
      localStorage.setItem("hc-demo-language", english ? "en" : "tr");
    } catch {
      /* Storage may be disabled. */
    }
    labels();
    if (user) await start();
  });
$("#logout").onclick = () =>
  run(async () => {
    if (!leave()) return;
    const epoch = sessionEpoch;
    let failed = false;
    try {
      await post("logout", {});
    } catch {
      failed = true;
    }
    if (epoch !== sessionEpoch) return;
    clear();
    if (failed)
      notice(
        t(
          "Yerel oturum kapatıldı. Sunucuda çıkış doğrulanamadı.",
          "Signed out locally. Server logout was not confirmed.",
        ),
        true,
      );
  });
$("#login form").onsubmit = (e) => {
  e.preventDefault();
  void run(async () => {
    const form = e.target;
    const data = Object.fromEntries(new FormData(form));
    form.elements.password.value = "";
    form.elements.code.value = "";
    session = (await post("login", data)).session;
    try {
      user = await command("profile");
    } catch (error) {
      clear();
      throw error;
    }
    warning = setTimeout(
      () => ($("#expiry").hidden = false),
      Math.max(0, user.until - Date.now() - 120000),
    );
    timer = setTimeout(
      () => {
        sessionEnded(pendingWrite);
      },
      Math.max(0, user.until - Date.now()),
    );
    await start();
  });
};
