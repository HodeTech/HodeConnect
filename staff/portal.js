import { dashboard } from "./dashboard.js";
import { applications } from "./applications.js";
import { shell } from "./shell.js";
import { usage } from "./usage.js";
import { studio } from "./studio.js";
import { tasks, deliveryState } from "./tasks.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  dialog = $("#confirm").parentElement,
  drawer = $("#drawer"),
  note = $("#notice");
function locale() {
  try {
    return sessionStorage.getItem("hc-language") === "en";
  } catch {
    return false;
  }
}
let english = locale(),
  user,
  lastRoute,
  retryAt = 0,
  dirty = false,
  editVersion = 0,
  epoch = 0,
  busy = false,
  flows,
  warning,
  freshWarning,
  timer,
  current,
  controller = new AbortController();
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
  if (error) note.setAttribute("role", "alert");
  else note.removeAttribute("role");
  note.hidden = !text;
  note.textContent = text;
  note.dataset.error = String(error);
  if (text && error) {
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
function confirmChange(title, info, targetScope = user.scope) {
  const form = $("#confirm");
  form.reset();
  $("#confirm h2").textContent = title;
  $("#confirm p").textContent = info;
  $("#confirm strong").textContent = targetScope;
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
  scope.setCustomValidity("");
  scope.oninput = () => scope.setCustomValidity("");
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (scope.value !== targetScope) {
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
  errorMessage,
  sessionView: {},
  t,
  stateText: (key) => deliveryState(t, key),
  box,
  button,
  el,
  select,
  run,
  command,
  notice,
  invalidField,
  confirmChange,
  applicationList,
  leave,
  rememberSection(section) {
    lastRoute = { name: "controls", appView: section };
  },
  get readonly() {
    return user?.readonly;
  },
  setDirty: (value) => {
    editVersion++;
    dirty = value;
  },
};
const { title, role, person, render } = shell(ui);
const powers = (key) =>
  ({
    admin: t(
      "Kullanıcıları, rol taleplerini, teslimatı, uygulama erişimini, finansı ve izinli şablonları yönetir. Kendi yetkisini değiştiremez.",
      "Manages people, role requests, delivery, application access, finance and eligible templates. Cannot change own role.",
    ),
    approver: t(
      "Çalışanların kendi görev rollerini değiştirme taleplerini inceler. Yönetici işlemleri onaya gelmez.",
      "Reviews employee requests to change their own working role. Admin actions do not require approval.",
    ),
    support: t(
      "Tam kimlikle maskeli mesaj arar. İçeriği göremez.",
      "Looks up masked status by ID. Cannot read content.",
    ),
    operations: t(
      "Durum ve raporları okur. Gönderimi durdurabilir, anahtar iptal edebilir. Yeniden açamaz.",
      "Reads reports and status. Can pause and revoke keys. Cannot resume.",
    ),
    finance: t(
      "Toplam maliyetleri ve fatura farklarını görür. Mesaj okuyamaz.",
      "Views aggregate costs and invoice differences. Cannot read messages.",
    ),
    editor: t(
      "Geliştirmede şablonları yönetir, şablon kullanımını görür ve izin varsa sentetik deneme yapar.",
      "Manages development templates, checks template usage and can run authorized synthetic tests.",
    ),
  })[key];
const status = (key) =>
  ({
    all: t("Tüm durumlar", "All statuses"),
    available: t("Erişim yok", "No access"),
    candidates: t("Eklenebilir", "Eligible to add"),
    invited: t("Davet edildi", "Invited"),
    active: t("Etkin", "Active"),
    suspended: t("Askıda", "Suspended"),
    expired: t("Süresi doldu", "Expired"),
    removed: t("Kaldırıldı", "Removed"),
    requested: t("Onay bekliyor", "Awaiting review"),
    approved: t("Kabul bekliyor", "Awaiting acceptance"),
    pending: t("Rol talebi", "Role requested"),
    denied: t("Reddedildi", "Denied"),
    applied: t("Uygulandı", "Applied"),
    read: t("Görüntülendi", "Read"),
    accepted: t("Kabul edildi", "Accepted"),
    cancelled: t("İptal edildi", "Cancelled"),
  })[key] ?? key;
function date(value) {
  if (!value) return t("Süresiz", "No end date");
  const locale = english ? "en-GB" : "tr-TR";
  return (
    new Date(value).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }) + " UTC"
  );
}
const loginLink = () => {
  const a = el(
    "a",
    t("Kurumsal hesabımla giriş yap", "Continue with work account"),
    "signin",
  );
  a.href = "/staff/v1/login";
  return a;
};
let pending,
  inFlight,
  refreshSeq = 0;
const uncertain = new Map();
const stopWarning = () =>
  t(
    "Durdurma doğrulanamadı. Bağımsız operatörle kontrol edin ve gerekirse VPN ile sağlayıcı erişimini kesin.",
    "Stop unconfirmed. Use the independent operator and isolate VPN and provider access if needed.",
  );
function offerResume(out, id, draft) {
  if (out.querySelector("[data-recover]")) return;
  const recover = button(
    t("Aynı işlemi tamamla", "Resume original operation"),
    async () => {
      if (
        uncertain.get(id)?.draft !== draft ||
        draft.actor !== user.person ||
        draft.scope !== user.scope
      )
        return;
      const response = await post(draft.replay, id);
      if (uncertain.get(id)?.draft !== draft) return;
      if (response.state === "pending") {
        notice(t("İşlem bekliyor", "Operation pending") + " · " + id);
        return;
      }
      if (response.state === "denied") {
        await settleOperation(id, response.state, draft);
        notice(status("denied") + " · " + id, true);
        return;
      }
      await settleOperation(id, "applied", draft);
      notice(
        t(
          "İşlem kaydedildi. Görünümü yenileyin.",
          "Operation saved. Refresh this view.",
        ) +
          " · " +
          id,
      );
    },
  );
  recover.dataset.recover = id;
  out.append(recover);
}
async function settleOperation(id, state, draft) {
  if (drawer.open) drawer.close();
  uncertain.delete(id);
  pendingNotice();
  if (
    state === "applied" &&
    draft?.scope === user.scope &&
    editVersion === draft.version &&
    ["quota", "designWrite", "trialSend"].includes(draft.replay?.action)
  ) {
    dirty = false;
    await refresh();
    if (current) await navigate(current);
    return;
  }
  if (
    state === "applied" &&
    current === "controls" &&
    draft?.scope === user.scope &&
    ["providerSave", "providerTest"].includes(draft.replay?.action) &&
    (!dirty || editVersion === draft.version)
  ) {
    dirty = false;
    await navigate("controls", false, false, "providers");
    return;
  }
  if (
    state === "applied" &&
    editVersion === draft?.version &&
    current === "controls"
  ) {
    dirty = false;
    await navigate(
      "controls",
      false,
      false,
      draft.subject === user.scope ? "overview" : "list",
    );
  } else if (state === "applied" && !dirty && current) await navigate(current);
}
// Reload recovery keeps opaque operation references only. Command bodies
// and editor data never leave memory. The server rechecks scope and actor.
function operationKey() {
  return "hc-operations/" + user.person + "/" + user.scope;
}
function storeOperations() {
  if (!user) return;
  try {
    const refs = Array.from(uncertain, ([id, { stop }]) => [id, stop]);
    if (refs.length)
      sessionStorage.setItem(operationKey(), JSON.stringify(refs));
    else sessionStorage.removeItem(operationKey());
  } catch {
    /* Storage may be disabled. The in-memory warning remains. */
  }
}
function restoreOperations() {
  try {
    const refs = JSON.parse(sessionStorage.getItem(operationKey()) ?? "[]");
    if (!Array.isArray(refs)) return;
    for (const ref of refs) {
      if (
        !Array.isArray(ref) ||
        typeof ref[0] !== "string" ||
        !/^[-0-9a-f]{36}$/i.test(ref[0])
      )
        continue;
      uncertain.set(ref[0], { stop: ref[1] === true });
    }
    pendingNotice();
  } catch {
    /* Optional tab storage. */
  }
}
function pendingNotice(
  item,
  stop = false,
  draft = undefined,
  resetting = false,
) {
  if (item && !uncertain.has(item)) uncertain.set(item, { stop, draft });
  if (!resetting) storeOperations();
  pending = uncertain.keys().next().value;
  const out = $("#pending");
  out.hidden = !pending;
  out.replaceChildren();
  for (const [id, { stop: emergency, draft }] of uncertain)
    out.append(
      el(
        "strong",
        (emergency ? stopWarning() + " " : "") +
          t("Tekrar göndermeyin. İşlem ", "Do not resubmit. Operation ") +
          id,
      ),
      button(t("Sonucu kontrol et", "Check outcome"), async () => {
        const res = await command("result", { id }).catch(async (error) => {
          if (error.status !== 404) throw error;
          if (
            !confirm(
              t(
                "İşlem kaydı bulunamadı. Bu kimlikle henüz başlamamış isteği iptal edip sonucu tekrar kontrol edin. Mevcut işlemler değişmez.",
                "No record found. Cancel any unstarted request with this ID and check again. Existing operations are unchanged.",
              ) +
                " " +
                id,
            )
          )
            return;
          return command("result", { id, closeMissing: true });
        });
        if (!res) return;
        if (
          res.state === "pending" &&
          draft?.replay &&
          draft.actor === user.person &&
          draft.scope === user.scope
        ) {
          offerResume(out, id, draft);
          return;
        }
        if (res.state !== "pending")
          await settleOperation(id, res.state, draft);
        notice(
          (res.state === "pending"
            ? t("İşlem bekliyor", "Operation pending")
            : status(res.state)) +
            " · " +
            id +
            (res.result?.recipients
              ? " · " + res.result.recipients.map((r) => r.messageId).join(", ")
              : ""),
        );
      }),
    );
}
function clearSessionView() {
  delete ui.sessionView.trial;
  delete ui.sessionView.usage;
  ui.sessionView = {};
}
function reset() {
  uncertain.clear();
  clearSessionView();
  lastRoute = undefined;
  retryAt = 0;
  $("#progress").hidden = $("#connectivity").hidden = true;
  pendingNotice(undefined, false, undefined, true);
  inFlight = undefined;
  refreshSeq++;
  epoch++;
  controller.abort();
  controller = new AbortController();
  user = flows = current = undefined;
  busy = dirty = false;
  clearTimeout(warning);
  clearTimeout(freshWarning);
  clearTimeout(timer);
  document.body.removeAttribute("aria-busy");
  $("#expiry").hidden = true;
  $("#expiry").replaceChildren();
  delete $("#expiry").dataset.key;
  $("#logout").hidden = $("aside").hidden = true;
  $("#menu")?.remove();
  if (drawer.open) drawer.close();
  if (dialog.open) dialog.close();
  $("main").prepend(...alerts);
  drawer.replaceChildren();
  $("#confirm").reset();
  for (const node of $("#confirm").querySelectorAll("strong,h2,p"))
    node.textContent = "";
  for (const key of ["nav", "#identity", "#scope", "#view"])
    $(key).replaceChildren();
  notice("");
  filter = { text: "", status: "all" };
}
function signIn(problem) {
  const ids = new Set([...uncertain.keys(), ...(inFlight ? [inFlight] : [])]);
  if (ids.size)
    problem =
      (problem ?? "") +
      " " +
      t("Sonucu kontrol edin. İşlem ", "Check outcome. Operation ") +
      [...ids].join(" · ") +
      ([...uncertain.values()].some((x) => x.stop) ? " " + stopWarning() : "");
  reset();
  view.replaceChildren(
    box(
      "card welcome",
      el("small", t("PERSONEL PANELİ", "STAFF PORTAL"), "eyebrow"),
      el("h1", t("HodeConnect’e giriş", "Sign in to HodeConnect")),
      el(
        "p",
        t(
          "Uygulamalarınıza ve erişim taleplerinize kurum hesabınızla ulaşın.",
          "Use your work account to access applications and invitations.",
        ),
      ),
      loginLink(),
      el(
        "small",
        t(
          "Giriş yardımı için kurumunuzun kimlik ekibine başvurun.",
          "Contact your identity team for sign-in assistance.",
        ),
      ),
    ),
  );
  if (problem) notice(problem, true);
}
function schedule() {
  const key = user.expires + user.freshUntil + english;
  if ($("#expiry").dataset.key === key) return;
  $("#expiry").dataset.key = key;
  clearTimeout(warning);
  clearTimeout(freshWarning);
  clearTimeout(timer);
  const left = Date.parse(user.expires) - Date.now();
  const banner = $("#expiry");
  banner.hidden = true;
  const fresh = Date.parse(user.freshUntil) - Date.now();
  if (Number.isFinite(fresh) && fresh < left)
    freshWarning = setTimeout(
      () => {
        if (!banner.hidden) return;
        banner.hidden = false;
        banner.replaceChildren(
          t(
            "Hassas işlemler için beş dakikalık doğrulama geçerlidir. Taslağınızı kaydedin. Süre dolduğunda yeniden giriş gerekir. ",
            "Sensitive actions require a sign-in within five minutes. Save your draft before signing in again. ",
          ),
          loginLink(),
        );
      },
      Math.max(0, fresh - 60000),
    );
  warning = setTimeout(
    () => {
      banner.hidden = false;
      const membershipEnd = user.until_at
        ? Date.parse(user.until_at)
        : Infinity;
      banner.replaceChildren(
        t(
          "Oturumunuz iki dakika içinde kapanacak. ",
          "Your session ends within two minutes. ",
        ),
        Math.min(Date.parse(user.ends), membershipEnd) -
          Date.parse(user.expires) >
          1000
          ? button(t("Süreyi uzat", "Extend session"), async () => {
              await command("extend");
              await refresh();
            })
          : loginLink(),
      );
    },
    Math.max(0, left - 120000),
  );
  timer = setTimeout(
    () => signIn(t("Oturum süreniz doldu.", "Your session expired.")),
    Math.max(0, left),
  );
}
async function post(command, operation) {
  const res = await fetch("/staff/v1/command", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Staff": "1",
      ...(user ? { "X-CSRF": user.csrf } : {}),
    },
    redirect: "error",
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    body: JSON.stringify({ scope: user?.scope ?? null, command, operation }),
  });
  const body = await res.json();
  if (!res.ok)
    throw Object.assign(new Error("Invalid portal state"), {
      status: res.status,
      field: body.field,
      retry: res.headers.get("retry-after"),
    });
  return body;
}
async function refresh() {
  const old = epoch;
  const seq = ++refreshSeq;
  let next;
  try {
    next = await post({ action: "profile" });
  } catch (e) {
    if (seq !== refreshSeq) return;
    throw e;
  }
  if (seq !== refreshSeq) return;
  if (user && user.readonly !== next.readonly) {
    signIn(
      t(
        "Yazma izni değişti. Yeniden giriş yapın.",
        "Write policy changed. Sign in again.",
      ),
    );
    throw new Error("Invalid portal state");
  }
  if (old !== epoch) throw new Error("Invalid portal state");
  if (user && user.id !== next.id) {
    signIn(
      t(
        "Oturum değişti. Sayfayı yenileyin.",
        "Session changed. Reload this page.",
      ),
    );
    throw new Error("Invalid portal state");
  }
  if (
    !user ||
    ["person", "id", "scope", "role", "readonly"].some(
      (key) => user[key] !== next[key],
    ) ||
    user.testing !== next.testing
  )
    clearSessionView();
  const entering =
    !user || user.person !== next.person || user.scope !== next.scope;
  user = next;
  if (entering) {
    uncertain.clear();
    restoreOperations();
  }
  retryAt = 0;
  $("#connectivity").hidden = true;
  schedule();
}
function refreshFailure(error, operation) {
  if (error.status === 401) {
    signIn(
      t("Oturum sona erdi.", "Session expired.") +
        (operation ? " · " + operation : ""),
    );
    return;
  }
  const wait = Math.min(300, Math.max(1, Number(error.retry) || 30));
  retryAt = Date.now() + wait * 1000;
  const out = $("#connectivity");
  out.hidden = false;
  out.textContent =
    (operation
      ? t("İşlem kaydedildi", "Change saved") + " · " + operation + ". "
      : "") +
    t(
      "Oturum bilgisi yenilenemedi. Taslağınız bu sekmede korunuyor. Kontrol için bekleme süresi (sn) ",
      "Session refresh unavailable. Keep this tab open to retain your draft. Next check in seconds ",
    ) +
    wait;
}
async function refreshAfterCommand(action, old, operation) {
  if (
    !["close", "switch", "accept", "decline", "extend", "result"].includes(
      action,
    )
  ) {
    try {
      await refresh();
    } catch (e) {
      if (old !== epoch) throw e;
      refreshFailure(e, operation);
      if (e.status === 401) throw e;
    }
  }
}
function checkPending(action, fields) {
  if (
    pending &&
    action !== "stop" &&
    !(
      action === "close" &&
      (fields.target === user.id || fields.target === "all")
    )
  )
    throw Object.assign(new Error("Operation unavailable"), {
      operation: pending,
    });
}
function rememberDraft(error, action, fields, version) {
  if (
    [
      "trialSend",
      "designWrite",
      "quota",
      "routeChange",
      "providerSave",
      "providerTest",
    ].includes(action)
  )
    error.draft = {
      version,
      replay: { action, ...fields },
      actor: user.person,
      scope: user.scope,
    };
  if (action === "applicationSave")
    error.draft = { version, subject: fields.subject };
}
function mapQuotaField(error, action) {
  if (
    error.status === 422 &&
    ["quota", "simulate"].includes(action) &&
    error.field
  ) {
    const leaf = String(error.field).split("/").at(-1);
    error.field = leaf === "zone" ? "ruleZone" : "rule-" + leaf;
  }
}
async function command(action, fields = {}) {
  const write = [
    "applicationSave",
    "designWrite",
    "trialSend",
    "quota",
    "routeChange",
    "providerSave",
    "providerTest",
    "close",
    "switch",
    "extend",
    "request",
    "assign",
    "decline",
    "requestRole",
    "withdraw",
    "accept",
    "decide",
    "cancel",
    "remove",
    "suspend",
    "pause",
    "revoke",
    "stop",
    "certificate",
    "probe",
    "save",
    "publish",
    "create",
    "delete",
    "disable",
  ].includes(action);
  if (write) checkPending(action, fields);
  const version = editVersion;
  if (write) fields = structuredClone(fields);
  const operation = write ? crypto.randomUUID() : undefined,
    old = epoch;
  let data;
  if (write) inFlight = operation;
  try {
    data = await post({ action, ...fields }, operation);
  } catch (error) {
    mapQuotaField(error, action);
    if (write && (!error.status || error.status >= 500)) {
      error.operation = operation;
      rememberDraft(error, action, fields, version);
    }
    throw error;
  } finally {
    if (write && old === epoch) inFlight = undefined;
  }
  if (old !== epoch) throw new Error("Invalid portal state");
  await refreshAfterCommand(action, old, operation);
  return data;
}
function highlightIssue(e, text) {
  if (e.status !== 422) return;
  const inputs = [
    ...(drawer.open ? drawer : view).querySelectorAll("[data-field]"),
  ];
  const path = String(e.field ?? "")
    .split("/")
    .filter(Boolean);
  const editor = inputs.some((x) => x.dataset.field === "studio-definition")
    ? "studio-definition"
    : "studio-body";
  const fallback = path.includes("variables") ? "studio-sample" : editor;
  const field =
    e.field &&
    e.field !== "reauth" &&
    [e.field, path[0], path.at(-1), fallback]
      .map((k) => inputs.find((x) => !x.disabled && x.dataset.field === k))
      .find(Boolean);
  if (field) {
    const detail = field.closest("details");
    if (detail) detail.open = true;
    invalidField(field, field.dataset.hint ?? text + " · " + e.field);
  }
}
function issue(e) {
  if (!e.stop && e.status === 401) {
    signIn(
      t(
        "Erişiminiz doğrulanamadı. Tekrar giriş yapın.",
        "Access could not be verified. Sign in again.",
      ),
    );
    return;
  }
  const text = errorMessage(e);
  notice(text, true);
  if (e.field === "reauth")
    note.append(
      " ",
      t(
        "Yazmak için yeniden giriş yapın. Önce taslağınızın bir kopyasını alın. ",
        "Sign in again to write. Copy your draft first. ",
      ),
      loginLink(),
    );
  if (e.operation) pendingNotice(e.operation, e.stop, e.draft);
  highlightIssue(e, text);
  if (e.status === 412) $("#view [data-conflict] button")?.focus();
}
function errorMessage(e) {
  if (e.status === 423 && e.field === "publication")
    return t(
      "Ticari bağın süresi dolana kadar ayarlar kilitli. Duraklatmak ayar kilidini açmaz. Üründe yeni işleri durdurun, gönderimi duraklatın ve son gönderim sonuçlarıyla iptalleri uzlaştırın. Planlı bakımda otomatik bağ yenilemeyi durdurup süre dolunca durumu yenileyin.",
      "Settings are locked until the commercial binding expires, even while paused. Stop new product jobs, pause sending and reconcile outstanding handoffs and cancellations. During planned maintenance stop automatic binding renewal, then refresh after expiry.",
    );
  let text;
  if (e.stop) text = stopWarning();
  else if (e.field === "testing")
    text = t(
      "Deneme gönderimi kapalı. Duraklatmayı ve erişim durumunu kontrol edin.",
      "Trial unavailable. Check pause and access status.",
    );
  else if (e.field === "recipient" && e.status === 422)
    text = t(
      "Tam ve geçerli bir alıcı adresi girin.",
      "Enter a complete, valid recipient address.",
    );
  else if (e.field === "apiVersion")
    text = t(
      "Kayıt için uygulamanın tüm kimliklerini REST v2 ile yenileyin.",
      "Reissue all application credentials for REST v2 before saving.",
    );
  else if (e.status === 503 && !e.operation)
    text =
      t(
        "Hizmet geçici olarak kullanılamıyor. Bekleme süresi (sn) ",
        "Service temporarily unavailable. Retry after (s) ",
      ) + (e.retry ?? 30);
  else if (e.operation)
    text =
      t(
        "Sonuç doğrulanıyor. Tekrar göndermeyin. İşlem ",
        "Confirming outcome. Do not resubmit. Operation ",
      ) + e.operation;
  else
    text =
      {
        403: t("İzin doğrulanamadı.", "Permission unavailable."),
        404: t("Kayıt bulunamadı.", "Record unavailable."),
        409:
          e.field === "last"
            ? t(
                "Önce kalıcı bir yedek yetkili ekleyin.",
                "Assign another permanent custodian first.",
              )
            : t(
                "Kayıt değişti. Yenileyip karşılaştırın.",
                "Record changed. Refresh and compare.",
              ),
        412: t(
          "Bu kayıt siz incelerken değişti. Güncel sürümü karşılaştırın.",
          "This record changed. Compare the latest version.",
        ),
        422: t("Girdi ve süreyi kontrol edin.", "Check the input and expiry."),
        413: t(
          "İstek veya kodlanmış ileti çok büyük. İçeriği ve alıcı sayısını kontrol edin.",
          "Request or encoded email too large. Check the content and recipient count.",
        ),
        423: t(
          "Değişiklikler kilitli. Operasyon ekibine başvurun.",
          "Changes locked. Contact operations.",
        ),
        429: t("Bekleme süresi (sn) ", "Retry after (s) ") + (e.retry ?? 30),
      }[e.status] ??
      t(
        "Bağlantı kesildi. Son durumu yenileyin.",
        "Connection interrupted. Refresh to confirm status.",
      );
  return text;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  refreshSeq++;
  const old = epoch;
  document.body.setAttribute("aria-busy", "true");
  const progress = $("#progress");
  progress.textContent = t("İşlem sürüyor…", "Working…");
  const feedback = setTimeout(() => {
    if (old === epoch) progress.hidden = false;
  }, 350);
  notice("");
  try {
    await fn();
  } catch (e) {
    if (old === epoch) issue(e);
  } finally {
    clearTimeout(feedback);
    if (old === epoch) {
      progress.hidden = true;
      busy = false;
      document.body.removeAttribute("aria-busy");
    }
  }
}
function field(text, input) {
  const label = el("label", text);
  label.append(input);
  return label;
}
const alerts = [$("#pending"), note, $("#connectivity"), $("#progress")];
drawer.addEventListener("close", () => {
  if (!drawer.open) $("main").prepend(...alerts);
});
function show(label, ...children) {
  const h = el("h2", label);
  h.id = "detail";
  const cancel = button(t("Vazgeç", "Cancel"), () => drawer.close());
  drawer.replaceChildren(box("stack", box("row", h, cancel), ...children));
  drawer.prepend(...alerts);
  drawer.showModal();
  cancel.focus();
}
function ticket() {
  const reason = el("input");
  reason.placeholder = "OPS-123";
  reason.required = true;
  reason.pattern = "[A-Z][A-Z0-9]{1,11}-[1-9][0-9]{0,11}";
  return reason;
}
let filter = { text: "", status: "all", role: "" };
function appendMemberActions(item, actions, update) {
  if (item.last_admin) {
    actions.append(
      el(
        "p",
        t(
          "Bu kapsamdaki tek kalıcı yönetici. Önce başka bir kalıcı yönetici atayın.",
          "Only permanent admin in this scope. Assign another permanent admin first.",
        ),
        "attention",
      ),
    );
    return;
  }
  if (item.pending)
    actions.append(
      button(
        item.personal
          ? t("Talebi iptal et", "Cancel request")
          : t("Daveti iptal et", "Cancel invitation"),
        () => update("cancel"),
        "danger",
      ),
    );
  else {
    actions.append(
      button(
        item.status === "active"
          ? t("Değişikliği incele", "Review change")
          : t("Doğrudan ekle", "Add directly"),
        () => update("assign"),
        "primary",
      ),
    );
    if (item.status !== "active")
      actions.append(button(t("Davet et", "Invite"), () => update("request")));
  }
  if (item.status === "active")
    for (const [type, label] of [
      ["suspend", t("Askıya al", "Suspend")],
      ["remove", t("Uygulamadan çıkar", "Remove from app")],
    ])
      actions.append(button(label, () => update(type), "danger"));
}
function detail(item) {
  const reason = ticket();
  const key = field(t("İş kaydı", "Ticket"), reason);
  const after = el("p", undefined, "summary");
  const selectRole = select(
    [
      "support",
      "finance",
      "operations",
      ...(user.environment === "development" && user.editorAvailable
        ? ["editor"]
        : []),
      "admin",
      "approver",
    ].map((k) => [k, role(k)]),
    t("Yeni rol", "New role"),
  );
  selectRole.value = item.role ?? "support";
  const until = el("input");
  until.type = "datetime-local";
  until.step = "0.001";
  if (item.status === "active" && item.until_at)
    until.value = item.until_at.slice(0, -1);
  const expiry = field(
    t("Bitiş · UTC (isteğe bağlı)", "End · UTC (optional)"),
    until,
  );
  const explain = () => (after.textContent = powers(selectRole.value));
  selectRole.onchange = explain;
  explain();
  const before = box(
    "card",
    person(item),
    el("strong", role(item.role) + " · " + status(item.status)),
    el(
      "p",
      item.status === "active"
        ? powers(item.role)
        : t("Etkin bir yetki yok.", "No current grant."),
    ),
    el("small", date(item.until_at)),
  );
  const actions = box("tools");
  const update = async (action) => {
    function changeData(action) {
      if (!reason.reportValidity()) return;
      const data = {
        reason: reason.value,
        target: item.id,
        revision: item.revision,
      };
      if (action === "request" || action === "assign") {
        if (!until.reportValidity()) return;
        data.role = selectRole.value;
        data.until = until.value
          ? new Date(until.value + "Z").toISOString()
          : null;
        if (
          item.status === "active" &&
          item.role === data.role &&
          (item.until_at ?? null) === data.until
        ) {
          selectRole.setCustomValidity(
            t(
              "Rol ve süre aynı. Değişiklik gerekmiyor.",
              "Role and end date are unchanged.",
            ),
          );
          selectRole.reportValidity();
          selectRole.setCustomValidity("");
          return;
        }
        if (data.until && Date.parse(data.until) <= Date.now()) {
          until.focus();
          until.setCustomValidity(
            t("Gelecekte bir tarih seçin.", "Select a future date."),
          );
          until.reportValidity();
          until.oninput = () => until.setCustomValidity("");
          return;
        }
      }
      if (action === "cancel") {
        data.target = item.invitation;
        data.revision = item.version;
      }

      return data;
    }
    const data = changeData(action);
    if (!data) return;
    const label = {
      request: t("Davet oluştur", "Create invitation"),
      assign:
        item.status === "active"
          ? t("Değişikliği uygula", "Apply change")
          : t("Erişim ver", "Grant access"),
      suspend: t("Askıya al", "Suspend"),
      remove: t("Uygulamadan çıkar", "Remove from app"),
      cancel: item.personal
        ? t("Talebi iptal et", "Cancel request")
        : t("Daveti iptal et", "Cancel invitation"),
    }[action];
    function explanation() {
      if (action === "cancel")
        return item.personal
          ? t(
              "Talep kapanır. Mevcut rol ve süre korunur.",
              "Closes the request without changing access or duration.",
            )
          : t(
              "Yalnızca bekleyen davet iptal edilir.",
              "Only the pending invitation will be cancelled.",
            );
      return data.role
        ? powers(data.role)
        : t(
            "Bu kapsamdaki erişim kaldırılır.",
            "Access to this scope will end.",
          );
    }
    const destination = data.role ? role(data.role) : label;
    const summary = box(
      "stack",
      person(item),
      el("strong", user.scope),
      el(
        "p",
        action === "cancel"
          ? role(item.proposed)
          : role(item.role) + " → " + destination,
      ),
      el("p", explanation()),
      el("small", data.reason + (data.role ? " · " + date(data.until) : "")),
    );
    function showConsequences() {
      if (data.role && item.status === "active" && item.until_at && !data.until)
        summary.append(
          el(
            "strong",
            t("Süre sınırı kalkacak.", "The time limit will be removed."),
            "stale",
          ),
        );
      if (data.role === "admin")
        summary.append(
          el(
            "strong",
            t(
              "Yönetici, bu üründe başka yöneticiler atayabilir ve operasyonel değişiklikler yapabilir.",
              "An administrator can appoint other administrators and change operational settings in this product.",
            ),
            "stale",
          ),
        );
      if (action === "request")
        summary.append(
          el(
            "p",
            t(
              "Davet bir sonraki kurumsal girişte görünür. E-posta gönderilmez. 24 saat veya seçilen bitiş süresinden önce, hangisi daha erkense kabul edilmelidir.",
              "The invitation appears at the next work sign-in. No email is sent. Accept before the selected end time or within 24 hours, whichever comes first.",
            ),
            "hint",
          ),
        );
      if (action === "assign")
        summary.append(
          el(
            "p",
            t(
              "Erişim hemen etkinleşir. İkinci kişi onayı veya davet kabulü gerekmez.",
              "Access takes effect immediately without a second reviewer or invitation.",
            ),
            "hint",
          ),
        );
      if (item.status === "active" && action !== "cancel")
        summary.append(
          el(
            "p",
            t(
              "Bu kapsamdaki mevcut oturumları kapanır. Yeniden giriş gerekir.",
              "Current sessions here will end. Sign in again to continue.",
            ),
            "stale",
          ),
        );
    }
    showConsequences();
    const old = [...drawer.childNodes];
    const back = button(t("Geri", "Back"), () => {
      drawer.replaceChildren(...old);
      reason.focus();
    });
    drawer.replaceChildren(
      ...alerts,
      box(
        "stack",
        el("h2", label),
        summary,
        box(
          "tools",
          back,
          button(
            label,
            async () => {
              await command(action, data);
              drawer.close();
              filter = {
                text: item.label,
                status: action === "request" ? "invited" : "all",
                role: "",
              };
              await navigate("members");
              notice(
                action === "request"
                  ? t(
                      "Davet hazır. Giriş bağlantısını çalışanla paylaşın.",
                      "Invitation ready. Share the portal link with the employee.",
                    )
                  : t("Değişiklik kaydedildi.", "Change recorded."),
              );
            },
            "primary",
          ),
        ),
      ),
    );
    drawer.querySelector("h2").id = "detail";
    back.focus();
  };
  appendMemberActions(item, actions, update);
  const label =
    item.status === "active"
      ? t("Erişimi düzenle", "Edit access")
      : t("Kullanıcı ekle", "Add user");
  show(
    item.pending ? t("Bekleyen işlem", "Pending change") : label,
    before,
    ...(item.pending
      ? [
          el(
            "p",
            role(item.proposed) +
              " · " +
              status(item.pending) +
              " · " +
              date(item.proposed_until),
          ),
        ]
      : [field(t("Yeni rol", "New role"), selectRole), after, expiry]),
    ...(item.pending
      ? [
          el(
            "small",
            item.ticket +
              " · " +
              t("Son işlem zamanı ", "Act before ") +
              date(item.expires),
          ),
        ]
      : []),
    ...(item.status !== "active" && !item.pending
      ? [
          el(
            "p",
            t(
              "Doğrudan ekleyerek anında erişim verin veya kişinin kurumsal girişte kabul edeceği bir davet oluşturun.",
              "Add directly for immediate access, or invite the person to accept at their next work sign-in.",
            ),
            "hint",
          ),
        ]
      : []),
    key,
    actions,
  );
}
function decide(item) {
  const reason = ticket();
  const act = (approve) => async () => {
    if (!reason.reportValidity()) return;
    const result = await command("decide", {
      target: item.id,
      revision: item.revision,
      approve,
      reason: reason.value,
    });
    drawer.close();
    await navigate("approvals");
    const approved =
      result.state === "active"
        ? t(
            "Yeni rol etkin. Çalışan tekrar giriş yapabilir.",
            "Role active. The employee can sign in again.",
          )
        : t(
            "Onaylandı. Çalışanın kabulü bekleniyor.",
            "Approved. Waiting for acceptance.",
          );
    notice(approve ? approved : t("Talep reddedildi.", "Request declined."));
  };
  show(
    t("Talebi incele", "Review request"),
    el("strong", user.scope),
    person({ ...item, id: item.target }),
    el("p", role(item.prior) + " → " + role(item.role)),
    ...(item.prior
      ? [
          el("strong", t("Kaldırılan erişim", "Access removed")),
          el("p", powers(item.prior)),
        ]
      : []),
    el("strong", t("Yeni erişim", "New access")),
    el("p", powers(item.role)),
    ...(item.requester === item.target
      ? [
          el(
            "small",
            t(
              "Onay, mevcut rolü değiştirir ve oturumları kapatır. Süre uzamaz.",
              "Approval replaces the current role and ends sessions without extending access.",
            ),
          ),
        ]
      : [
          el(
            "small",
            t(
              "Önceki sürümden devreden davet. Onaydan sonra çalışan kabul eder.",
              "Legacy invitation. The recipient must accept after approval.",
            ),
          ),
        ]),
    el("p", powers(item.role), "summary"),
    el(
      "p",
      t("Talep eden · ", "Requested by · ") + item.author + " · " + item.reason,
    ),
    el("p", t("Erişim sonu · ", "Access until · ") + date(item.until_at)),
    el("p", t("Karar sonu · ", "Review by · ") + date(item.expires)),
    field(t("Karar kaydı", "Decision ticket"), reason),
    box(
      "tools",
      button(t("Reddet", "Decline"), act(false), "danger"),
      button(t("Onayla", "Approve"), act(true), "primary"),
    ),
  );
}
function eventName(key) {
  return (
    {
      read: t("Görüntüleme", "Read"),
      draft: t("Taslak", "Draft"),
      archive: t("Arşivleme", "Archive"),
      trialSend: t("Sentetik gönderim", "Synthetic delivery"),
      designWrite: t("Şablon yönetimi", "Template management"),
      providerSave: t("Sağlayıcı ayarları", "Provider settings"),
      providerTest: t("Sağlayıcı teslimat testi", "Provider delivery test"),
      routeChange: t("Profil rotası", "Profile route"),
      quota: t("Kota değişikliği", "Quota change"),
      usageExport: t("Kullanım dışa aktarımı", "Usage export"),
      applicationSave: t("Uygulama kaydı", "Application saved"),
      trace: t("Adresle mesaj arama", "Address lookup"),
      find: t("Mesaj sorgusu", "Message lookup"),
      request: t("Davet", "Invitation"),
      requestRole: t("Rol talebi", "Role request"),
      withdraw: t("Talep geri çekildi", "Request withdrawn"),
      assign: t("Rol atandı", "Role assigned"),
      decline: t("Davet reddedildi", "Invitation declined"),
      decide: t("Karar", "Decision"),
      accept: t("Kabul", "Acceptance"),
      close: t("Çıkış", "Sign out"),
      switch: t("Geçiş", "Switch"),
      login: t("Giriş", "Sign in"),
      remove: t("Çıkarma", "Removal"),
      suspend: t("Askıya alma", "Suspension"),
      cancel: t("İptal", "Cancellation"),
      extend: t("Uzatma", "Extension"),
      bootstrap_admin: t("İlk yönetici", "Initial admin"),
      bootstrap_approver: t("İlk onaylayan", "Initial reviewer"),
      reconcile: t("Uzlaştırma", "Reconciliation"),
      pause: t("Duraklatma", "Pause"),
      stop: t("Tam durdurma", "Stop access"),
      probe: t("Bağlantı denetimi", "Connection check"),
      certificate: t("Sertifika iptali", "Certificate revocation"),
      revoke: t("Yetki iptali", "Revocation"),
      publish: t("Yayınlama", "Publication"),
      save: t("Kayıt", "Save"),
      create: t("Oluşturma", "Creation"),
      disable: t("Kapatma", "Deactivation"),
      delete: t("Silme", "Deletion"),
    }[key] ?? key
  );
}
async function directory(name) {
  const root = box(
    "stack",
    box(
      "row section-heading",
      el("h1", title(name)),
      button(t("Yenile", "Refresh"), () => navigate(name)),
    ),
  );
  const listing = box("listing");
  const feedback = el("output");
  feedback.setAttribute("aria-live", "polite");
  const search = el("input");
  search.type = "search";
  search.maxLength = 100;
  search.value = filter.text;
  search.placeholder = t("Ad veya kullanıcı kimliği", "Name or user ID");
  search.setAttribute("aria-label", search.placeholder);
  const state = select(
    [
      "all",
      "candidates",
      "active",
      "invited",
      "pending",
      "suspended",
      "removed",
      "expired",
    ].map((x) => [x, status(x)]),
    t("Durum", "Status"),
  );
  const roles = select(
    [
      ["", t("Tüm roller", "All roles")],
      ...[
        "admin",
        "approver",
        "operations",
        "support",
        "editor",
        "finance",
      ].map((k) => [k, role(k)]),
    ],
    t("Rol filtresi", "Filter by role"),
  );
  roles.value = filter.role ?? "";
  const guidance = box("guide");
  state.value = filter.status;
  let stack = [];
  const apply = async () => {
    await load([], {
      text: search.value,
      status: state.value,
      role: roles.value,
    });
  };
  const clear = button(t("Temizle", "Reset"), async () => {
    roles.value = "";
    state.value = "all";
    search.value = "";
    await apply();
    search.focus();
  });
  roles.onchange = state.onchange = () => run(apply);
  search.onkeydown = (e) => {
    if (e.key === "Enter") void run(apply);
  };
  if (name === "members") {
    const invite = button(
      t("+ Kullanıcı ekle", "+ Add user"),
      async () => {
        search.value = "";
        roles.value = "";
        state.value = "candidates";
        await apply();
        search.focus();
      },
      "primary",
    );
    if (!user.readonly) root.firstChild.append(invite);
    root.append(
      el(
        "p",
        t(
          "Bu uygulamadaki erişimi yönetin. Kullanıcıları kurum dizininden seçin.",
          "Manage access to this application. Select people from your work directory.",
        ),
      ),
      box(
        "filters",
        search,
        roles,
        state,
        button(t("Ara", "Search"), apply),
        clear,
      ),
      guidance,
    );
  }
  if (name === "approvals") root.append(el("p", powers("approver"), "hint"));
  const pages = box("tools");
  async function load(proposed = stack, next = filter) {
    const cursor = proposed.at(-1);
    const active = document.activeElement;
    roles.disabled = search.disabled = state.disabled = true;
    let result;
    try {
      result = await command(name, {
        ...(name === "members"
          ? {
              search: next.text,
              status: next.status,
              ...(next.role ? { role: next.role } : {}),
            }
          : {}),
        ...(cursor ? { [name === "audit" ? "before" : "after"]: cursor } : {}),
      });
      stack = proposed;
      filter = next;
    } finally {
      state.value = next.status;
      search.value = next.text;
      roles.value = next.role ?? "";
      roles.disabled = search.disabled = state.disabled = false;
      if (active === search || active === state || active === roles)
        active.focus();
    }
    const { items, more } = result;
    listing.replaceChildren();
    guidance.replaceChildren();
    function memberGuidance() {
      if (name === "members") {
        if (next.status === "candidates")
          guidance.append(
            el(
              "p",
              t(
                "Kişiyi seçin, rol ve süre belirleyin. Listede yoksa önce kurumsal dizinde bu uygulamaya eklenmesi gerekir.",
                "Select a person, role and duration. Missing people need to be added to this application in the work directory first.",
              ),
              "hint",
            ),
          );
        if (next.status === "invited") {
          const url = location.origin + "/";
          const link = el("input");
          link.readOnly = true;
          link.value = url;
          link.setAttribute(
            "aria-label",
            t("Giriş bağlantısı", "Sign-in link"),
          );
          guidance.append(
            box(
              "card",
              el(
                "b",
                t("Giriş bağlantısını paylaşın", "Share the sign-in link"),
              ),
              el(
                "p",
                t(
                  "Davet yalnız seçilen kurum hesabında görünür. Otomatik e-posta gönderilmez.",
                  "Only the invited work account can accept. No email is sent automatically.",
                ),
              ),
              box(
                "tools",
                link,
                button(t("Bağlantıyı kopyala", "Copy link"), async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    notice(t("Bağlantı kopyalandı.", "Link copied."));
                  } catch {
                    link.select();
                    notice(
                      t(
                        "Seçili adresi kopyalayın.",
                        "Copy the selected address.",
                      ),
                    );
                  }
                }),
              ),
            ),
          );
        }
      }
    }
    memberGuidance();
    for (const x of items) {
      function auditRow() {
        listing.append(
          box(
            "entry",
            box(
              "name",
              el("strong", eventName(x.action)),
              el("small", date(x.at)),
            ),
            box(
              "name",
              el(
                "b",
                x.outcome === "pending"
                  ? t("İşlem bekliyor", "Operation pending")
                  : status(x.details?.state ?? x.outcome),
              ),
              ...(x.action === "trace"
                ? [
                    el(
                      "small",
                      [
                        x.details.sender && t("Gönderici", "Sender"),
                        x.details.recipient && t("Alıcı", "Recipient"),
                        x.details.days + t(" gün", " days"),
                        x.details.rows + t(" sonuç", " results"),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    ),
                  ]
                : []),
              ...(x.details?.role ? [el("small", role(x.details.role))] : []),
              ...(x.action === "designWrite" && x.details?.action
                ? [
                    el(
                      "small",
                      eventName(x.details.action) +
                        " · " +
                        t("Sözleşme ", "Contract ") +
                        x.details.contractVersion +
                        " · v" +
                        (x.details.contentVersion ?? "—"),
                    ),
                  ]
                : []),
              el("small", x.reason),
            ),
            box(
              "name",
              el(
                "small",
                (x.action === "routeChange"
                  ? x.details.profile + " · " + (x.details.target ?? x.target)
                  : x.target) +
                  " · r" +
                  (x.prior ??
                    (["providerSave", "routeChange"].includes(x.action)
                      ? x.details.revision
                      : undefined) ??
                    "—") +
                  " → r" +
                  (x.revision ?? "—"),
              ),
              el("small", x.operation, "mono"),
              el("small", role(x.role) + " · " + (x.actor ?? "—").slice(0, 8)),
            ),
          ),
        );
      }
      if (name === "audit") {
        auditRow();
        continue;
      }
      function memberRow() {
        const member = name === "members";
        const until = !x.pending && x.role ? date(x.until_at) : "—";
        const who = person(member ? x : { ...x, id: x.target });
        const row = box(
          "entry",
          who,
          box(
            "name",
            el(
              "b",
              x.personal
                ? role(x.role) + " → " + role(x.proposed)
                : role(x.proposed ?? x.role),
            ),
            el(
              "small",
              x.pending ? t("Son gün ", "Expires ") + date(x.expires) : until,
            ),
          ),
          el(
            "span",
            member ? status(x.pending ?? x.status) : x.reason,
            "pill " + (x.pending ?? x.status ?? "requested"),
          ),
        );
        if (
          (member ? x.id : x.target) !== user.person &&
          x.requester !== user.person &&
          !user.readonly
        ) {
          const btn = button(rowAction(member, x), () =>
            member ? detail(x) : decide(x),
          );
          btn.setAttribute("aria-label", btn.textContent + " · " + x.label);
          row.append(btn);
        } else
          row.append(
            el(
              "small",
              user.readonly ? t("Salt okunur", "Read only") : t("Siz", "You"),
            ),
          );
        listing.append(row);
      }
      memberRow();
    }
    function pageControls() {
      if (!items.length)
        listing.append(
          el(
            "p",
            name === "members"
              ? t(
                  "Eşleşme yok. Filtreleri temizleyin.",
                  "No matches. Reset the filters.",
                )
              : t("Şu an kayıt yok.", "Nothing here yet."),
            "empty",
          ),
        );
      feedback.textContent =
        t("Sayfa ", "Page ") +
        (stack.length + 1) +
        " · " +
        items.length +
        t(" kayıt", " records");
      pages.replaceChildren();
      if (stack.length)
        pages.append(
          button(t("Önceki", "Previous"), async () => {
            await load(stack.slice(0, -1));
            feedback.focus();
          }),
        );
      if (more)
        pages.append(
          button(t("Sonraki", "Next"), async () => {
            await load([...stack, items.at(-1).id ?? items.at(-1).seq]);
            feedback.focus();
          }),
        );
    }
    pageControls();
  }
  feedback.tabIndex = -1;
  await load();
  root.append(listing, box("row", feedback, pages));
  return root;
}
function rowAction(member, x) {
  if (!member) return t("Karar ver", "Review");
  if (x.pending) return t("İncele", "Details");
  return x.status === "active" ? t("Düzenle", "Edit") : t("Ekle", "Add");
}
function ask(label, info, fn) {
  show(
    label,
    el("p", info),
    button(
      label,
      async () => {
        await fn();
        drawer.close();
      },
      "primary",
    ),
  );
}
function applicationList(fromControls = false) {
  const onDashboard = current === "dashboard";
  const grants = box("card", el("h2", t("Uygulamalarım", "My applications")));
  grants.id = "applications";
  grants.tabIndex = -1;
  for (const grant of user.grants) {
    const [, project, application, environment] = grant.scope.split("/");
    const openControls =
      fromControls || (onDashboard && grant.role === "admin");
    const current = grant.scope === user.scope;
    function appendGrant() {
      grants.append(
        box(
          "row application-choice",
          box(
            "name",
            el("strong", project + " · " + application),
            el("small", grant.scope, "mono"),
          ),
          ...(fromControls
            ? [
                el(
                  "span",
                  environment === "production"
                    ? "⚠ " + environment
                    : environment,
                  environment === "production" ? "tag stale" : "tag",
                ),
              ]
            : []),
          el("span", role(grant.role), "pill"),
          current
            ? el("b", t("Geçerli", "Current"))
            : button(t("Geçiş yap", "Switch"), () =>
                ask(
                  t("Uygulamayı aç", "Open application"),
                  [
                    grant.scope,
                    role(grant.role),
                    openControls
                      ? t("Uygulamalar", "Applications")
                      : t("Ana menü", "Main navigation"),
                    t(
                      "Kaydedilmemiş değişiklikler silinir.",
                      "Unsaved changes will be lost.",
                    ),
                  ].join(" · "),
                  async () => {
                    await command("switch", { scope: grant.scope });
                    location.replace(
                      openControls ? "/?view=applications" : "/",
                    );
                  },
                ),
              ),
        ),
      );
    }
    appendGrant();
    grants.lastElementChild.dataset.scope = grant.scope;
    if (fromControls) {
      const row = grants.lastElementChild;
      if (current) row.classList.add("selected-app");
      else
        row
          .querySelector("button")
          .setAttribute(
            "aria-label",
            t("Geçiş yap · ", "Switch · ") + grant.scope,
          );
    }
  }
  return grants;
}
function invitations(root) {
  for (const offer of user.offers) {
    const info =
      offer.scope + " · " + role(offer.role) + " · " + date(offer.until_at);
    root.append(
      box(
        "card",
        el("h2", t("Erişim daveti", "Invitation")),
        el("p", info),
        el("small", t("Davet sonu · ", "Accept by · ") + date(offer.expires)),
        el("p", powers(offer.role)),
        ...(user.readonly
          ? []
          : [
              button(
                t("Daveti reddet", "Decline invitation"),
                () =>
                  ask(
                    t("Daveti reddet", "Decline invitation"),
                    info,
                    async () => {
                      await command("decline", {
                        target: offer.id,
                        revision: offer.revision,
                        scope: offer.scope,
                      });
                      location.replace("/");
                    },
                  ),
                "danger",
              ),
            ]),
        user.readonly
          ? el("p", t("Salt okunur", "Read only"))
          : button(
              t("Daveti kabul et", "Accept invitation"),
              () =>
                ask(t("Kabul et", "Accept"), info, async () => {
                  await command("accept", {
                    target: offer.id,
                    revision: offer.revision,
                    scope: offer.scope,
                  });
                  location.replace("/");
                }),
              "primary",
            ),
      ),
    );
  }
}
function roleRequests(root) {
  if (["editor", "operations", "finance", "support"].includes(user.role)) {
    const req = user.roleRequest;
    const card = box(
      "card",
      el("h2", t("Görev rolüm", "My working role")),
      el("b", role(user.role)),
      el("p", powers(user.role)),
    );
    if (req)
      card.append(
        el(
          "p",
          role(req.role) +
            " · " +
            status("requested") +
            " · " +
            req.reason +
            " · " +
            date(req.expires),
          "hint",
        ),
      );
    if (!user.readonly)
      card.append(
        button(
          req
            ? t("Talebi geri çek", "Withdraw request")
            : t("Rol değişikliği iste", "Request role change"),
          () => {
            const reason = ticket();
            const options = [
              "support",
              "finance",
              "operations",
              ...(user.environment === "development" && user.editorAvailable
                ? ["editor"]
                : []),
            ].filter((k) => k !== user.role);
            const choice = select(
              options.map((k) => [k, role(k)]),
              t("İstenen rol", "Requested role"),
            );
            const desc = el("p", powers(choice.value), "summary");
            choice.onchange = () => (desc.textContent = powers(choice.value));
            show(
              req
                ? t("Talebi geri çek", "Withdraw request")
                : t("Rol değişikliği", "Change working role"),
              el("strong", user.scope),
              ...(req
                ? [el("p", role(req.role))]
                : [
                    choice,
                    desc,
                    el(
                      "p",
                      t(
                        "Mevcut rolünüz karar verilene kadar korunur. Onaylanırsa rol değişir, süre uzamaz ve yeniden giriş gerekir.",
                        "Your current role remains until approval. Approval replaces your role without extending access. Sign in again afterwards.",
                      ),
                    ),
                  ]),
              field(t("İş kaydı", "Ticket"), reason),
              button(
                req
                  ? t("Geri çek", "Withdraw")
                  : t("İncelemeye gönder", "Submit for review"),
                async () => {
                  if (!reason.reportValidity()) return;
                  if (req)
                    await command("withdraw", {
                      target: req.id,
                      revision: req.revision,
                      reason: reason.value,
                    });
                  else
                    await command("requestRole", {
                      target: user.person,
                      revision: user.revision,
                      reason: reason.value,
                      role: choice.value,
                    });
                  drawer.close();
                  await navigate("account", false, true);
                  notice(
                    req
                      ? t("Talep geri çekildi.", "Request withdrawn.")
                      : t(
                          "Talep incelemeye gönderildi.",
                          "Request submitted for review.",
                        ),
                  );
                },
                "primary",
              ),
            );
          },
        ),
      );
    root.append(card);
  }
}
function account() {
  const root = box(
    "stack",
    el(
      "h1",
      !user.scope && user.grants.length
        ? t("Ürün seçin", "Choose a product")
        : title("account"),
    ),
    el("p", user.label + (user.role ? " · " + role(user.role) : "")),
  );
  invitations(root);
  roleRequests(root);
  if (user.destinations?.length) {
    const other = box(
      "card",
      el("h2", t("Ortam değiştir", "Switch environment")),
    );
    for (const destination of user.destinations)
      other.append(
        button(destination.scope, () =>
          ask(
            t("Yeniden giriş yap", "Sign in again"),
            destination.scope + " · " + destination.domain,
            async () => {
              if (pending)
                throw Object.assign(new Error("Operation unavailable"), {
                  operation: pending,
                });
              await command("close", { target: user.id });
              reset();
              location.replace(
                "https://" + destination.domain + "/staff/v1/login",
              );
            },
          ),
        ),
      );
    root.append(other);
  }
  if (user.grants.length > 1 || (!user.scope && user.grants.length))
    root.append(applicationList());
  const sessions = box("card", el("h2", t("Açık oturumlar", "Sessions")));
  for (const s of user.sessions) {
    const own = s.id === user.id;
    const info =
      (s.scope ?? "—") + " · " + date(s.touched) + " · " + s.id.slice(0, 8);
    sessions.append(
      box(
        "row",
        box(
          "name",
          el(
            "strong",
            own
              ? t("Bu cihaz", "This device")
              : t("Diğer oturum", "Other session"),
          ),
          el("small", info),
        ),
        button(
          own
            ? t("Çıkış yap", "Sign out")
            : t("Oturumu kapat", "Close session"),
          () =>
            ask(t("Oturumu sonlandır", "End session"), info, () =>
              logout(s.id),
            ),
        ),
      ),
    );
    const row = sessions.lastElementChild;
    const description = row.querySelector("small");
    description.id = "session-" + s.id;
    row
      .querySelector("button")
      .setAttribute("aria-describedby", description.id);
  }
  sessions.append(
    button(
      t("Tüm oturumları kapat", "Sign out everywhere"),
      () => ask(t("Tümünü kapat", "End all"), user.label, () => logout("all")),
      "danger",
    ),
  );
  root.append(
    sessions,
    el(
      "p",
      t(
        "Geçiş anahtarı ve kurtarma işlemlerini kurum hesabınızda yönetin.",
        "Manage passkeys and recovery in your work account.",
      ),
    ),
  );
  return root;
}
async function logout(target) {
  if (!leave()) return;
  const self = target === user.id || target === "all";
  try {
    await command("close", { target });
  } catch (e) {
    if (!self) throw e;
    if (e.operation) pendingNotice(e.operation);
    return signIn(
      t(
        "Yerel görünüm kapatıldı. Sunucuda çıkış doğrulanamadı.",
        "Local view closed. Server logout is unconfirmed.",
      ),
    );
  }
  if (target === user.id || target === "all") signIn();
  else {
    await navigate("account");
  }
}
function renderView(name, appView) {
  if (name === "dashboard") return dashboard(ui, user, navigate);
  if (name === "controls")
    return applications(ui, user, flows.controls, navigate, appView);
  if (name === "account") return account();
  if (name === "usage") return usage(ui, user);
  if (name === "studio") return studio(ui, user);
  return flows[name] ? flows[name]() : directory(name);
}
async function navigate(
  name,
  push = false,
  known = false,
  appView = undefined,
) {
  if (!leave()) return;
  dirty = false;
  const old = epoch;
  if (["account", "dashboard"].includes(name) && !known) await refresh();
  current = name;
  lastRoute = { name, appView };
  const url = name === "controls" ? "/?view=applications" : "/";
  if (push) history.pushState({ name, appView }, "", url);
  else history.replaceState({ name, appView }, "", url);
  for (const b of $("nav").children)
    b.setAttribute("aria-current", String(b.dataset.name === name));
  const menu = $("#menu");
  if (menu) {
    menu.setAttribute("aria-expanded", "false");
    menu.textContent = t("Menü", "Menu") + "   ▾";
  }
  view.replaceChildren(el("p", t("Yükleniyor…", "Loading…")));
  try {
    const content = await renderView(name, appView);
    if (old !== epoch) return;
    view.replaceChildren(content);
    const h = view.querySelector("h1");
    if (h) {
      h.tabIndex = -1;
      h.focus();
    }
  } catch (e) {
    if (old === epoch)
      view.replaceChildren(
        el("h1", title(name)),
        el("p", user.scope),
        button(t("Yeniden yükle", "Reload"), () =>
          navigate(name, false, false, appView),
        ),
      );
    throw e;
  }
}
function screens() {
  if (!user.scope && user.grants.some((g) => g.role === "admin"))
    return ["dashboard", "account"];
  if (user.management) {
    if (user.role === "admin")
      return [
        "dashboard",
        "controls",
        "members",
        "approvals",
        "audit",
        "account",
      ];
    if (user.role !== "approver") return ["account"];
  }
  return [
    ...({
      admin: [
        "dashboard",
        "report",
        "usage",
        ...(user.designs || user.testing ? ["studio"] : []),
        "find",
        "controls",
        "finance",
        "members",
        "approvals",
        "audit",
      ],
      approver: ["approvals", "audit"],
      operations: ["report", "usage", "find", "controls"],
      support: ["find"],
      editor: [
        ...(user.designs || user.testing ? ["studio"] : []),
        ...(user.messaging ? ["usage"] : []),
      ],
      finance: ["finance", "usage"],
    }[user.role] ?? []),
    "account",
  ];
}
async function start() {
  flows = tasks(ui, view, user, navigate);
  render(user, screens(), navigate);
  $("#menu")?.remove();
  if (screens().length > 4) {
    const menu = button("", () => {
      const open = menu.getAttribute("aria-expanded") !== "true";
      menu.setAttribute("aria-expanded", String(open));
      menu.textContent = open
        ? t("Menüyü kapat", "Close menu")
        : t("Menü", "Menu") + "   ▾";
    });
    menu.id = "menu";
    menu.setAttribute("aria-controls", "main-nav");
    const nav = $("nav");
    nav.id = "main-nav";
    nav.before(menu);
    menu.onkeydown = nav.onkeydown = (e) => {
      if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
        menu.click();
        menu.focus();
      }
    };
  }
  if (user.scope && user.grants.length > 1)
    $("#scope").append(
      button(t("Ürün değiştir", "Switch product"), async () => {
        await navigate("account", true);
        $("#applications")?.focus();
      }),
    );
  const fromList =
    new URLSearchParams(location.search).get("view") === "applications" &&
    screens().includes("controls");
  const landing = user.offers.length ? "account" : screens()[0];
  const first = current ?? (fromList ? "controls" : landing);
  const section = fromList
    ? new URLSearchParams(location.search).get("section")
    : undefined;
  await navigate(first, false, true, lastRoute?.appView ?? section);
}
function labels() {
  document.documentElement.lang = t("tr", "en");
  document.title = "HodeConnect · " + t("Personel paneli", "Staff portal");
  $("#language").lang = t("en", "tr");
  $("#language").textContent = t("English", "Türkçe");
  $("#logout").textContent = t("Çıkış", "Sign out");
  $("nav").setAttribute("aria-label", t("Ana menü", "Main navigation"));
}
$("#language").onclick = () =>
  run(async () => {
    if (!leave()) return;
    dirty = false;
    english = !english;
    try {
      sessionStorage.setItem("hc-language", t("tr", "en"));
    } catch {
      /* preference is optional */
    }
    labels();
    if (user) {
      schedule();
      await start();
    } else signIn();
  });
$("#logout").onclick = () => run(() => logout(user.id));
window.onpopstate = (e) => {
  if (!user) return;
  if (drawer.open || busy || !screens().includes(e.state?.name) || !leave()) {
    if (drawer.open) drawer.close();
    const section = lastRoute?.appView;
    let url = "/";
    if (current === "controls")
      url =
        "/?view=applications" +
        (section ? "&section=" + encodeURIComponent(section) : "");
    history.pushState(lastRoute, "", url);
    return;
  }
  dirty = false;
  void run(() => navigate(e.state.name, false, false, e.state.appView));
};
async function observe() {
  if (user && !busy && !document.hidden && Date.now() >= retryAt) {
    const last = epoch;
    try {
      await refresh();
    } catch (error) {
      if (last === epoch) refreshFailure(error);
    }
  }
}
setInterval(observe, 30000);
document.addEventListener("visibilitychange", observe);
window.onpageshow = (e) => {
  if (e.persisted) location.reload();
};
labels();
await run(async () => {
  if (location.hash === "#login-failed") {
    history.replaceState(null, "", location.pathname + location.search);
    return signIn(
      t("Giriş tamamlanamadı. Yeniden deneyin.", "Sign-in failed. Try again."),
    );
  }
  try {
    await refresh();
  } catch (e) {
    if (e.status === 401) return signIn();
    signIn(t("Oturum bilgisi alınamadı.", "Session unavailable."));
    view.firstChild.append(
      button(t("Tekrar dene", "Retry"), () => location.reload()),
    );
    return;
  }
  await start();
});
