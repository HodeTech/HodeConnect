import { library } from "./editor.js";
const $ = (s) => document.querySelector(s),
  view = $("#view"),
  note = $("#notice"),
  dialog = $("dialog");
let english = false,
  session = "",
  user,
  timer,
  warning,
  busy = false,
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
  $("#workspace").hidden = true;
  for (const id of ["#view", "nav", "#scope", "#identity"])
    $(id).replaceChildren();
  $("#login form").reset();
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
  const old = session;
  const res = await fetch("/" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(9000),
    headers: {
      "X-Staff": "1",
      "Content-Type": "application/json",
      ...(session ? { authorization: "Bearer " + session } : {}),
    },
    body: JSON.stringify(data),
  });
  const payload = await res.json();
  if (old !== session) throw { status: 401 };
  if (!res.ok) throw { status: res.status, field: payload.field };
  return payload;
}
const command = (action, fields = {}) => post("command", { action, ...fields });
function invalidField(field, text) {
  let hint = field.parentElement.querySelector(".field-error");
  if (!hint) {
    hint = el("small", "", "field-error");
    hint.id = "error-" + field.dataset.field;
    field.after(hint);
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
async function run(fn) {
  if (busy) return;
  busy = true;
  notice("");
  document.body.setAttribute("aria-busy", "true");
  try {
    await fn();
  } catch (e) {
    if (e.status === 401) clear();
    notice(message(e.status), true);
    const field = [...document.querySelectorAll("[data-field]")].find(
      (x) => x.dataset.field === e.field,
    );
    if (field) invalidField(field, field.dataset.hint ?? message(e.status));
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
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
    scope.focus();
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
function metrics(items) {
  return box(
    "metrics",
    ...items.map(([name, value]) =>
      box("card", el("small", name), el("b", value ?? "—")),
    ),
  );
}
async function report(days = 7) {
  const d = await command("report", { days });
  const choose = select(
    [1, 7, 30].map((n) => [n, n + t(" gün", " days")]),
    t("Dönem", "Period"),
    async (n) => {
      choose.value = String(days);
      choose.disabled = true;
      try {
        const next = await report(Number(n));
        view.replaceChildren(next);
        next.querySelector("select").focus();
      } finally {
        choose.disabled = false;
      }
    },
  );
  choose.value = String(days);
  const root = box(
    "stack",
    box(
      "row",
      el("h1", t("Teslimat ve maliyet", "Delivery and costs")),
      choose,
    ),
    el(
      "p",
      d.start.slice(0, 10) +
        " → " +
        d.asOf.slice(0, 19).replace("T", " ") +
        " UTC",
    ),
  );
  const s = d.summary;
  if (s) {
    root.append(
      el(
        "p",
        user.environment === "staging"
          ? t(
              "Amazon SES · Gerçek test · Kabul dönemine göre",
              "Amazon SES · Real test · By admission period",
            )
          : t(
              "Geliştirme · Sentetik alıcı · Kabul dönemine göre",
              "Development · Synthetic sink · By admission period",
            ),
        "tag",
      ),
    );
    const percentage = (value) =>
      value == null
        ? "—"
        : new Intl.NumberFormat(english ? "en" : "tr", {
            style: "percent",
            maximumFractionDigits: 2,
          }).format(value);
    if (!s.admitted)
      root.append(
        el(
          "p",
          t(
            d.feed === "synthetic"
              ? "Bu dönemde mesaj yok. API konsolundan örnek oluşturabilirsiniz."
              : "Bu dönemde mesaj yok. API konsolunda gönderimi onaylamak gerçek bir e-posta gönderebilir.",
            d.feed === "synthetic"
              ? "No messages in this period. Create a sample in the API console."
              : "No messages in this period. Confirming a send in the API console may deliver real email.",
          ),
        ),
      );
    if (s.incomplete || ["stale", "missing"].includes(d.feed))
      root.append(
        el(
          "p",
          t(
            "Eksik, çelişkili veya eski kanıt. Oran hesaplanmadı.",
            "Incomplete, disputed or stale evidence. Rate unavailable.",
          ),
          "stale",
        ),
      );
    root.append(
      metrics([
        [t("Kabul", "Admitted"), s.admitted],
        [t("Sağlayıcı kabulü", "Accepted"), s.accepted],
        [t("Teslim", "Delivered"), s.delivered],
        [
          t("Teslim oranı", "Delivery rate"),
          d.rate == null
            ? "—"
            : new Intl.NumberFormat(english ? "en" : "tr", {
                style: "percent",
                maximumFractionDigits: 1,
              }).format(d.rate),
        ],
        [t("Şikâyet", "Complaints"), s.complaints],
        [t("Kalıcı ret", "Hard bounce"), s.bounces],
        [t("Şikâyet oranı", "Complaint rate"), percentage(d.complaintRate)],
        [t("Kalıcı ret oranı", "Hard bounce rate"), percentage(d.bounceRate)],
        [t("Bekleyen", "Pending"), s.pending],
        [
          t("Teslim kanıtı bekleyen", "Awaiting delivery evidence"),
          s.submitted,
        ],
        [t("İnceleme gereken", "Under review"), s.disputed],
        [t("Belirsiz", "Unknown"), s.unknown],
        [t("Geciken", "Delayed"), s.delayed],
        [t("Süresi dolan", "Expired"), s.expired],
      ]),
    );
    if (s.missing_ack)
      root.append(
        el(
          "p",
          t(
            "Doğrudan onay süresi bilinmeyen kabul sayısı · ",
            "Acceptances without direct acknowledgement timing · ",
          ) + s.missing_ack,
          "stale",
        ),
      );
    if (s.missing_ready)
      root.append(
        el(
          "p",
          t(
            "İlk hazır olma zamanı eksik olan örnek sayısı · ",
            "Missing initial ready samples · ",
          ) + s.missing_ready,
          "stale",
        ),
      );
    for (const a of d.ages)
      root.append(
        el(
          "p",
          a.profile +
            " · " +
            a.state +
            " × " +
            a.count +
            t(" · En eski ", " · Oldest ") +
            a.seconds +
            " s",
        ),
      );
    const ms = (a) => a?.map(Math.round).join(" / ") ?? "—";
    const events = box(
      "card",
      el("h2", t("Geri bildirim · Alınma günü", "Feedback · Receipt day")),
    );
    if (!d.arrivals.length) events.append(el("p", t("Olay yok", "No events")));
    for (const v of d.arrivals)
      events.append(
        box(
          "row",
          el("b", v.day + " · " + v.kind + " × " + v.count),
          el(
            "small",
            t("İlk olay / son alım ", "First event / last receipt ") +
              (v.first_event ?? "—") +
              " / " +
              v.last_receipt,
          ),
        ),
      );
    root.append(
      box(
        "pair",
        box(
          "card",
          el("h2", t("Gecikme · ms", "Latency · ms")),
          el("small", "p50 / p95 / p99"),
          el("b", t("Kuyruk ", "Queue ") + ms(s.queue)),
          el("b", t("Aktarım ", "Handoff ") + ms(s.handoff)),
          el(
            "p",
            t(
              "En eski belirsiz veya geciken kayıt ",
              "Oldest unknown or delayed ",
            ) + (s.oldest == null ? "—" : Math.floor(s.oldest) + " s"),
          ),
        ),
        events,
      ),
    );
  }
  const costs = box(
    "card",
    el(
      "h2",
      t(
        "Dönemdeki denemeler · Mikro birim",
        "Attempts in period · Micro-units",
      ),
    ),
    el(
      "p",
      t(
        "Her para birimi ayrı tutulur. Boş alanlar için kanıt yok.",
        "Currencies are separate. Dashes indicate unavailable evidence.",
      ),
    ),
  );
  if (d.invoiceError)
    costs.append(
      el(
        "p",
        t(
          "Fatura dosyası okunamadı veya kayıtlar çelişkili. Dosya izinlerini, biçimi ve sürümleri kontrol edin. Yalnız defter verileri gösteriliyor.",
          "Invoice file unavailable or inconsistent. Check permissions, format and revisions. Showing ledger data only.",
        ),
        "stale",
      ),
    );
  if (!d.costs.length)
    costs.append(
      el(
        "p",
        t("Maliyet veya fatura kaydı yok.", "No cost or invoice recorded."),
      ),
    );
  for (const v of d.costs)
    costs.append(
      el("h3", v.currency),
      metrics([
        [t("Ücretli deneme", "Billable attempts"), v.attempts],
        [t("Fatura sürümü", "Invoice revision"), v.revision],
        [t("Tahmin", "Estimate"), v.debit],
        [t("Rezerve", "Held"), v.held],
        [t("Fatura", "Invoice"), v.invoiced],
        [t("Düzeltme", "Adjustment"), v.adjustment],
        [t("Fark", "Difference"), v.difference],
      ]),
    );
  root.append(costs);
  return root;
}
function find() {
  const id = el("input");
  id.placeholder = "msg_…";
  id.setAttribute("aria-label", t("Mesaj kimliği", "Message ID"));
  const result = box("stack");
  result.setAttribute("aria-live", "polite");
  id.oninput = () => result.replaceChildren();
  const submit = button(t("Durumu getir", "Find status"), async () => {
    result.replaceChildren();
    const requested = id.value.trim();
    const {
      message: m,
      timeline,
      truncated,
    } = await command("find", { id: requested });
    if (id.value.trim() !== requested || m.id !== requested) return;
    result.append(
      el("code", m.id),
      el("h2", m.state + " · " + m.profile + " · r" + m.revision),
      el(
        "p",
        t("Kabul / son değişiklik ", "Admitted / changed ") +
          m.admitted +
          " / " +
          m.changed,
      ),
      el(
        "p",
        t("Hazır / son süre ", "Ready / deadline ") +
          m.due +
          " / " +
          m.deadline,
      ),
    );
    if (truncated)
      result.append(
        el(
          "p",
          t(
            "Yalnız son 50 kayıt gösteriliyor. Alınma zamanı bilinmeyenler en sonda.",
            "Only the latest 50 records are shown. Unknown receipt times sort last.",
          ),
          "stale",
        ),
      );
    if (!timeline.length)
      result.append(
        el("p", t("Sağlayıcı kanıtı yok.", "No provider evidence.")),
      );
    for (const e of timeline)
      result.append(
        box(
          "row",
          el("b", e.kind),
          el(
            "p",
            t("Olay / alım ", "Event / received ") +
              (e.occurred_at ?? "—") +
              " / " +
              (e.received_at ?? "—"),
          ),
        ),
      );
  });
  id.onkeydown = (e) => {
    if (e.key === "Enter") submit.click();
  };
  return box(
    "card",
    el("h1", t("Mesajı izle", "Trace a message")),
    el(
      "p",
      t(
        "Yalnız tam mesaj kimliğiyle arayın. Tüm zamanlar UTC.",
        "Use an exact message ID. All times UTC.",
      ),
    ),
    id,
    submit,
    result,
  );
}
async function controls() {
  const c = await command("controls");
  const panel = box(
    "card",
    el("h1", user.project + " / " + user.app),
    el(
      "p",
      user.environment +
        " · " +
        user.provider +
        " · " +
        user.senders.join(", "),
    ),
    el(
      "p",
      user.limitPerMinute +
        t(" istek/dk · ", " requests/min · ") +
        user.recipientLimitPerHour +
        t(" alıcı başına/saat", " per recipient/hour"),
    ),
    el("h2", c.paused ? t("Duraklatıldı", "Paused") : t("Etkin", "Active")),
  );
  function action(name, label, info, key) {
    return button(
      label,
      async () => {
        const confirm = await confirmChange(label, info);
        if (!confirm) return;
        try {
          await command(name, {
            ...confirm,
            revision: c.revision,
            ...(key ? { key } : {}),
          });
        } catch (e) {
          if (e.status === 409) {
            await navigate("controls");
            notice(
              t(
                "Uygulama durumu değişti. Güncel durumu kontrol edin.",
                "Application status changed. Review the refreshed state.",
              ),
              true,
            );
            return;
          }
          throw e;
        }
        await navigate("controls");
      },
      "danger",
    );
  }
  if (!c.paused)
    panel.append(
      action(
        "pause",
        t("Gönderimi durdur", "Pause sending"),
        t(
          "Yeni kabul ve gönderim durur. Devam için bağımsız kontrol gerekir.",
          "Stops admissions and dispatch. Independent review is required for resume.",
        ),
      ),
    );
  for (const key of c.keys)
    panel.append(
      box(
        "row",
        box(
          "stack",
          el("strong", key.scopes.join(", ")),
          el("small", key.id.slice(0, 12) + " · " + key.expiresAt),
        ),
        key.revoked
          ? el("b", t("İptal edildi", "Revoked"))
          : action(
              "revoke",
              t("Yetkiyi kaldır", "Revoke"),
              key.scopes.join(", ") +
                " · " +
                key.id.slice(0, 12) +
                t(" · Geri alınamaz", " · Irreversible"),
              key.id,
            ),
      ),
    );
  return panel;
}
async function navigate(name) {
  if (!leave()) return;
  dirty = false;
  current = name;
  view.replaceChildren(el("p", t("Yükleniyor…", "Loading…")));
  for (const b of $("nav").children)
    b.setAttribute("aria-current", String(b.dataset.name === name));
  try {
    const next = await { report, controls, find, library: () => library(ui) }[
      name
    ]();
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
  const labels = {
    report: t("Genel bakış", "Overview"),
    controls: t("Uygulama", "Application"),
    find: t("Mesaj ara", "Find message"),
    library: t("Şablonlar", "Templates"),
  };
  const screens = {
    operations: ["report", "find", "controls"],
    support: ["find"],
    finance: ["report"],
    editor: ["library"],
  }[user.role];
  const scope = $("#scope");
  scope.replaceChildren();
  for (const part of user.scope.split("/")) {
    if (scope.childNodes.length) scope.append("/", el("wbr"));
    scope.append(part);
  }
  $("#identity").textContent =
    user.actor +
    " · " +
    new Date(user.until).toISOString().slice(11, 19) +
    " UTC";
  $("nav").replaceChildren(
    ...screens.map((name) => {
      const b = button(labels[name], () => navigate(name));
      b.dataset.name = name;
      return b;
    }),
  );
  $("#workspace").hidden = false;
  $("#login").hidden = true;
  $("#logout").hidden = false;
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
    labels();
    if (user) await start();
  });
$("#logout").onclick = async () => {
  if (!leave()) return;
  const out = post("logout", {});
  clear();
  notice("");
  await out.catch(() => {});
};
$("#login form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const form = e.target;
    const data = Object.fromEntries(new FormData(form));
    form.reset();
    session = (await post("login", data)).session;
    user = await command("profile");
    warning = setTimeout(
      () => ($("#expiry").hidden = false),
      Math.max(0, user.until - Date.now() - 120000),
    );
    timer = setTimeout(
      () => {
        clear();
        notice(message(401), true);
      },
      Math.max(0, user.until - Date.now()),
    );
    await start();
  });
};
