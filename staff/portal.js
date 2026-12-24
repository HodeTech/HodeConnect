import { library } from "./editor.js";
import { tasks } from "./tasks.js";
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
  dirty = false,
  epoch = 0,
  busy = false,
  flows,
  warning,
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
function invalidField(field, text) {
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
  get readonly() {
    return user?.readonly;
  },
  setDirty: (value) => (dirty = value),
};
const title = (name) =>
  ({
    members: t("Üyeler", "Members"),
    approvals: t("Onaylar", "Approvals"),
    audit: t("Erişim geçmişi", "Access history"),
    account: t("Hesabım", "My account"),
    controls: t("Uygulama", "Application"),
    report: t("Teslimat ve maliyet", "Delivery and costs"),
    library: t("Şablonlar", "Templates"),
    find: t("Mesaj takibi", "Message tracking"),
  })[name];
function role(key) {
  return (
    {
      admin: t("Dizin yöneticisi", "Directory admin"),
      approver: t("Onaylayan", "Reviewer"),
      support: t("Destek", "Support"),
      operations: t("Operasyon", "Operations"),
      finance: t("Finans", "Finance"),
      editor: t("Editör", "Editor"),
    }[key] ?? t("Rol yok", "No role")
  );
}
const powers = (key) =>
  ({
    admin: t(
      "Üyeleri yönetebilir. Kendi yetkisini değiştiremez.",
      "Manages members. Cannot change own role.",
    ),
    approver: t(
      "Başkasının talebini onaylar veya reddeder. Rol veremez.",
      "Reviews requests from others. Cannot assign roles.",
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
      "Geliştirmede şablon düzenler, yayımlar ve kapatır.",
      "Edits, publishes and disables development templates.",
    ),
  })[key];
const status = (key) =>
  ({
    all: t("Tüm durumlar", "All statuses"),
    available: t("Erişim yok", "No access"),
    active: t("Etkin", "Active"),
    suspended: t("Askıda", "Suspended"),
    expired: t("Süresi doldu", "Expired"),
    removed: t("Kaldırıldı", "Removed"),
    requested: t("Onay bekliyor", "Awaiting review"),
    approved: t("Kabul bekliyor", "Awaiting acceptance"),
    pending: t("Sonuç bekliyor", "Pending"),
    denied: t("Reddedildi", "Denied"),
    applied: t("Uygulandı", "Applied"),
  })[key] ?? key;
const date = (value) =>
  value
    ? new Date(value).toLocaleString(english ? "en-GB" : "tr-TR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC"
    : t("Süresiz", "No end date");
const icon = (key) => {
  const paths = {
    members:
      "M16 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M16 4q6 3 0 6 M18 13q4 1 4 7",
    audit: "M3 12a9 9 0 1 0 2-6L3 9 M3 4v5h5 M12 7v5l4 2",
    account:
      "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M5 19q7-11 14 0",
    approvals: "M20 11v9H4V4h11 M9 10l4 4L22 4",
    find: "M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 15l6 6",
    report: "M4 20V9 M12 20V4 M20 20v-7",
    library: "M4 3h16v18H4z M4 9h16 M10 9v12",
    controls: "M4 4v16 M12 4v16 M20 4v16 M1 9h6 M9 16h6 M17 7h6",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", paths[key]);
  svg.append(path);
  return svg;
};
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
function pendingNotice(id) {
  pending = id;
  const out = $("#pending");
  out.hidden = !id;
  out.replaceChildren();
  if (!id) return;
  out.append(
    el(
      "strong",
      t("Tekrar göndermeyin. İşlem ", "Do not resubmit. Operation ") + id,
    ),
    button(t("Sonucu kontrol et", "Check outcome"), async () => {
      const res = await command("result", { id });
      if (res.state !== "pending") {
        pendingNotice();
        if (res.state === "applied" && !dirty && current)
          await navigate(current);
      }
      notice(status(res.state) + " · " + id);
    }),
  );
}
function reset() {
  pendingNotice();
  inFlight = undefined;
  refreshSeq++;
  epoch++;
  controller.abort();
  controller = new AbortController();
  user = flows = current = undefined;
  busy = dirty = false;
  clearTimeout(warning);
  clearTimeout(timer);
  document.body.removeAttribute("aria-busy");
  $("#expiry").hidden = true;
  $("#expiry").replaceChildren();
  delete $("#expiry").dataset.key;
  $("#logout").hidden = $("aside").hidden = true;
  if (drawer.open) drawer.close();
  if (dialog.open) dialog.close();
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
  const id = pending ?? inFlight;
  if (id)
    problem =
      (problem ?? "") +
      " " +
      t("Sonucu kontrol edin. İşlem ", "Check outcome. Operation ") +
      id;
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
  const key = user.expires + english;
  if ($("#expiry").dataset.key === key) return;
  $("#expiry").dataset.key = key;
  clearTimeout(warning);
  clearTimeout(timer);
  const left = Date.parse(user.expires) - Date.now();
  const banner = $("#expiry");
  banner.hidden = true;
  warning = setTimeout(
    () => {
      banner.hidden = false;
      banner.replaceChildren(
        t(
          "Oturumunuz iki dakika içinde kapanacak. ",
          "Your session ends within two minutes. ",
        ),
        Date.parse(user.ends) - Date.now() > 120000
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
    throw Object.assign(new Error(), {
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
    throw Error();
  }
  if (old !== epoch) throw Error();
  if (user && user.id !== next.id) {
    signIn(
      t(
        "Oturum değişti. Sayfayı yenileyin.",
        "Session changed. Reload this page.",
      ),
    );
    throw Error();
  }
  user = next;
  schedule();
}
async function command(action, fields = {}) {
  const write = [
    "close",
    "switch",
    "extend",
    "request",
    "accept",
    "decide",
    "cancel",
    "remove",
    "suspend",
    "pause",
    "revoke",
    "save",
    "publish",
    "create",
    "delete",
    "disable",
  ].includes(action);
  if (
    write &&
    pending &&
    !(
      action === "close" &&
      (fields.target === user.id || fields.target === "all")
    )
  )
    throw Object.assign(Error(), { operation: pending });
  const operation = write ? crypto.randomUUID() : undefined,
    old = epoch;
  let data;
  if (write) inFlight = operation;
  try {
    data = await post({ action, ...fields }, operation);
  } catch (error) {
    if (write && (!error.status || error.status >= 500))
      error.operation = operation;
    throw error;
  } finally {
    if (write && old === epoch) inFlight = undefined;
  }
  if (old !== epoch) throw Error();
  if (!["close", "switch", "accept", "extend", "result"].includes(action)) {
    try {
      await refresh();
    } catch (e) {
      if (old === epoch)
        signIn(
          t("Oturum doğrulanamadı.", "Session unavailable.") +
            (operation ? " · " + operation : ""),
        );
      throw e;
    }
  }
  return data;
}
function issue(e) {
  if (drawer.open) drawer.close();
  if (e.status === 401 || (e.status === 503 && !e.operation)) {
    signIn(
      t(
        "Erişiminiz doğrulanamadı. Tekrar giriş yapın.",
        "Access could not be verified. Sign in again.",
      ),
    );
    return;
  }
  const text = e.operation
    ? t(
        "Sonuç doğrulanıyor. Tekrar göndermeyin. İşlem ",
        "Confirming outcome. Do not resubmit. Operation ",
      ) + e.operation
    : ({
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
        423: t(
          "Değişiklikler kilitli. Operasyon ekibine başvurun.",
          "Changes locked. Contact operations.",
        ),
        429: t("Bekleme süresi (sn) ", "Retry after (s) ") + (e.retry ?? 30),
      }[e.status] ??
      t(
        "Bağlantı kesildi. Son durumu yenileyin.",
        "Connection interrupted. Refresh to confirm status.",
      ));
  notice(text, true);
  if (e.field === "reauth") note.append(" ", loginLink());
  if (e.operation) pendingNotice(e.operation);
  const field = [...view.querySelectorAll("[data-field]")].find(
    (x) => x.dataset.field === e.field,
  );
  if (field) invalidField(field, field.dataset.hint ?? text);
  if (e.status === 412) $("#view [data-conflict] button")?.focus();
}
async function run(fn) {
  if (busy) return;
  busy = true;
  refreshSeq++;
  const old = epoch;
  document.body.setAttribute("aria-busy", "true");
  notice("");
  try {
    await fn();
  } catch (e) {
    if (old === epoch) issue(e);
  } finally {
    if (old === epoch) {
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
function show(label, ...children) {
  const h = el("h2", label);
  h.id = "detail";
  const cancel = button(t("Vazgeç", "Cancel"), () => drawer.close());
  drawer.replaceChildren(box("stack", box("row", h, cancel), ...children));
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
let filter = { text: "", status: "all" };
function person(item) {
  return box(
    "who",
    el("span", item.label.slice(0, 1).toLocaleUpperCase(), "avatar"),
    box(
      "name",
      el("strong", item.label),
      el("small", item.id.slice(0, 8), "mono"),
    ),
  );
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
      ...(user.editing ? ["editor"] : []),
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
    if (!reason.reportValidity()) return;
    const data = {
      reason: reason.value,
      target: item.id,
      revision: item.revision,
    };
    if (action === "request") {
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
    const label = {
      request: t("Onaya gönder", "Request review"),
      suspend: t("Askıya al", "Suspend"),
      remove: t("Uygulamadan çıkar", "Remove from app"),
      cancel: t("Daveti iptal et", "Cancel invitation"),
    }[action];
    const summary = box(
      "stack",
      person(item),
      el("strong", user.scope),
      el(
        "p",
        action === "cancel"
          ? role(item.proposed)
          : role(item.role) + " → " + role(data.role),
      ),
      el(
        "p",
        action === "cancel"
          ? t(
              "Yalnızca bekleyen davet iptal edilir.",
              "Only the pending invitation will be cancelled.",
            )
          : data.role
            ? powers(data.role)
            : t(
                "Bu kapsamdaki erişim kaldırılır.",
                "Access to this scope will end.",
              ),
      ),
      el("small", data.reason + (data.role ? " · " + date(data.until) : "")),
    );
    if (data.role && item.status === "active" && item.until_at && !data.until)
      summary.append(
        el(
          "strong",
          t("Süre sınırı kalkacak.", "The time limit will be removed."),
          "stale",
        ),
      );
    if (item.status === "active")
      summary.append(
        el(
          "p",
          t(
            "Bu kapsamdaki oturumları hemen kapanır. Yeni erişim için ayrı onay ve kabul gerekir.",
            "Sessions here end immediately. New access requires approval and acceptance.",
          ),
          "stale",
        ),
      );
    const old = [...drawer.childNodes];
    const back = button(t("Geri", "Back"), () => {
      drawer.replaceChildren(...old);
      reason.focus();
    });
    drawer.replaceChildren(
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
              await navigate("members");
              notice(
                action === "request"
                  ? t(
                      "Onay bekliyor. Yeni erişim henüz açılmadı.",
                      "Awaiting review. New access has not started.",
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
  if (item.pending)
    actions.append(
      button(
        t("Daveti iptal et", "Cancel invitation"),
        () => update("cancel"),
        "danger",
      ),
    );
  else {
    actions.append(
      button(
        t("Talebi incele", "Review request"),
        () => update("request"),
        "primary",
      ),
    );
    if (item.status === "active")
      for (const [type, label] of [
        ["suspend", t("Askıya al", "Suspend")],
        ["remove", t("Uygulamadan çıkar", "Remove from app")],
      ])
        actions.append(button(label, () => update(type), "danger"));
  }
  show(
    t("Erişim ayrıntıları", "Access details"),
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
    key,
    actions,
  );
}
function decide(item) {
  const reason = ticket();
  const act = (approve) => async () => {
    if (!reason.reportValidity()) return;
    await command("decide", {
      target: item.id,
      revision: item.revision,
      approve,
      reason: reason.value,
    });
    drawer.close();
    await navigate("approvals");
    notice(
      approve
        ? t(
            "Onaylandı. Çalışanın kabulü bekleniyor.",
            "Approved. Waiting for acceptance.",
          )
        : t("Talep reddedildi.", "Request declined."),
    );
  };
  show(
    t("Talebi incele", "Review request"),
    el("strong", user.scope),
    person({ ...item, id: item.target }),
    el("p", role(item.prior) + " → " + role(item.role)),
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
      request: t("Davet talebi", "Request"),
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
  search.placeholder = t("Üye adı ara", "Search by name");
  search.setAttribute("aria-label", search.placeholder);
  const state = select(
    ["all", "available", "active", "suspended", "removed", "expired"].map(
      (x) => [x, status(x)],
    ),
    t("Durum", "Status"),
  );
  state.value = filter.status;
  let stack = [];
  const apply = async () => {
    await load([], { text: search.value, status: state.value });
  };
  const clear = button(t("Temizle", "Reset"), async () => {
    state.value = "all";
    search.value = "";
    await apply();
    search.focus();
  });
  state.onchange = () => run(apply);
  search.onkeydown = (e) => {
    if (e.key === "Enter") run(apply);
  };
  if (name === "members") {
    const invite = button(
      t("+ Davet et", "+ Invite"),
      async () => {
        search.value = "";
        state.value = "available";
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
          "Kurum dizininden bir kişi seçin. Yeni roller bağımsız incelemeden sonra etkinleşir.",
          "Choose a directory member. New roles need independent review.",
        ),
      ),
      box("filters", search, state, button(t("Ara", "Search"), apply), clear),
    );
  }
  const pages = box("tools");
  async function load(proposed = stack, next = filter) {
    const cursor = proposed.at(-1);
    const active = document.activeElement;
    search.disabled = state.disabled = true;
    let result;
    try {
      result = await command(name, {
        ...(name === "members"
          ? { search: next.text, status: next.status }
          : {}),
        ...(cursor ? { [name === "audit" ? "before" : "after"]: cursor } : {}),
      });
      stack = proposed;
      filter = next;
    } finally {
      state.value = filter.status;
      search.value = filter.text;
      search.disabled = state.disabled = false;
      if (active === search || active === state) active.focus();
    }
    const { items, more } = result;
    listing.replaceChildren();
    for (const x of items) {
      if (name === "audit") {
        listing.append(
          box(
            "entry",
            box(
              "name",
              el("strong", eventName(x.action)),
              el("small", date(x.at)),
            ),
            box("name", el("b", status(x.outcome)), el("small", x.reason)),
            box(
              "name",
              el(
                "small",
                x.target +
                  " · r" +
                  (x.prior ?? "—") +
                  " → r" +
                  (x.revision ?? "—"),
              ),
              el("small", x.operation, "mono"),
              el("small", role(x.role) + " · " + (x.actor ?? "—").slice(0, 8)),
            ),
          ),
        );
        continue;
      }
      const member = name === "members";
      const who = person(member ? x : { ...x, id: x.target });
      const row = box(
        "entry",
        who,
        box(
          "name",
          el("b", role(x.proposed ?? x.role)),
          el(
            "small",
            x.pending
              ? date(x.proposed_until)
              : !x.role
                ? "—"
                : date(x.until_at),
          ),
        ),
        el(
          "span",
          member ? status(x.pending ?? x.status) : x.reason,
          "pill " + (x.pending ?? x.status),
        ),
      );
      if (
        (member ? x.id : x.target) !== user.person &&
        x.requester !== user.person &&
        !user.readonly
      ) {
        const btn = button(
          member ? t("İncele", "Details") : t("Karar ver", "Review"),
          () => (member ? detail(x) : decide(x)),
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
  feedback.tabIndex = -1;
  await load();
  root.append(listing, box("row", feedback, pages));
  return root;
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
function account() {
  const root = box(
    "stack",
    el("h1", title("account")),
    el("p", user.label + " · " + role(user.role)),
  );
  for (const offer of user.offers) {
    const info =
      offer.scope + " · " + role(offer.role) + " · " + date(offer.until_at);
    root.append(
      box(
        "card",
        el("h2", t("Erişim daveti", "Invitation")),
        el("p", info),
        el("p", powers(offer.role)),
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
              if (pending) throw Object.assign(Error(), { operation: pending });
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
  if (user.grants.length > 1 || !user.scope) {
    const grants = box("card", el("h2", t("Uygulamalarım", "My applications")));
    for (const grant of user.grants)
      grants.append(
        box(
          "row",
          el("strong", grant.scope),
          el("small", role(grant.role)),
          grant.scope === user.scope
            ? el("b", t("Geçerli", "Current"))
            : button(t("Geçiş yap", "Switch"), () =>
                ask(
                  t("Uygulamayı aç", "Open application"),
                  grant.scope,
                  async () => {
                    await command("switch", { scope: grant.scope });
                    location.replace("/");
                  },
                ),
              ),
        ),
      );
    if (user.grants.length) root.append(grants);
  }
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
async function navigate(name, push = false, known = false) {
  if (!leave()) return;
  dirty = false;
  const old = epoch;
  if (name === "account" && !known) await refresh();
  current = name;
  if (push) history.pushState({ name }, "", "/");
  for (const b of $("nav").children)
    b.setAttribute("aria-current", String(b.dataset.name === name));
  view.replaceChildren(el("p", t("Yükleniyor…", "Loading…")));
  try {
    const content = await (name === "account"
      ? account()
      : name === "library"
        ? library(ui)
        : flows[name]
          ? flows[name]()
          : directory(name));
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
        button(t("Yeniden yükle", "Reload"), () => navigate(name)),
      );
    throw e;
  }
}
function screens() {
  return [
    ...({
      admin: ["members", "audit"],
      approver: ["approvals", "audit"],
      operations: ["report", "find", "controls"],
      support: ["find"],
      editor: user.editing ? ["library"] : [],
      finance: ["report"],
    }[user.role] ?? []),
    "account",
  ];
}
async function start() {
  flows = tasks(ui, view, user, navigate);
  $("#scope").textContent =
    (user.scope?.endsWith("/production") ? "⚠ " : "") +
    (user.scope ?? t("Kapsam seçimi", "Select application"));
  if (user.readonly) $("#scope").append(t(" · Salt okunur", " · Read only"));
  $("#scope").classList.toggle(
    "production",
    user.scope?.endsWith("/production"),
  );
  $("#identity").replaceChildren(
    person({ label: user.label, id: role(user.role).slice(0, 8) }),
    el("small", role(user.role)),
  );
  $("#identity .mono").remove();
  $("#logout").hidden = $("aside").hidden = false;
  $("#foot").textContent = user.readonly
    ? t("Salt okunur", "Read only")
    : t("Özel erişim", "Private access");
  $("nav").replaceChildren(
    ...screens().map((name) => {
      const b = button(title(name), () => navigate(name, true));
      b.dataset.name = name;
      b.prepend(icon(name));
      return b;
    }),
  );
  const first = current ?? (user.offers.length ? "account" : screens()[0]);
  history.replaceState({ name: first }, "", "/");
  await navigate(first, false, true);
}
function labels() {
  document.documentElement.lang = t("tr", "en");
  document.title = "HodeConnect · " + t("Personel paneli", "Staff portal");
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
  if (drawer.open) {
    drawer.close();
    history.pushState({ name: current }, "", "/");
    return;
  }
  if (user && !busy && screens().includes(e.state?.name))
    run(() => navigate(e.state.name));
};
async function observe() {
  if (user && !busy && !document.hidden) {
    const last = epoch;
    try {
      await refresh();
    } catch {
      if (last === epoch)
        signIn(t("Oturum doğrulanamadı.", "Session unavailable."));
    }
  }
}
setInterval(observe, 30000);
document.addEventListener("visibilitychange", observe);
window.onpageshow = (e) => {
  if (e.persisted) location.reload();
};
labels();
run(async () => {
  if (location.hash === "#login-failed")
    return signIn(
      t("Giriş tamamlanamadı. Yeniden deneyin.", "Sign-in failed. Try again."),
    );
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
