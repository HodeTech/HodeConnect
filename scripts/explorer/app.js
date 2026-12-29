import { batchItems, validBatch } from "./scripts/integration/results.js";
import { maxBytes } from "./src/shared/batch.js";
import { openGuide } from "./guide.js";
import { setupForms } from "./forms.js";
const el = (id) => document.getElementById(id);
const node = (tag, text, className) => {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
};
const json = (value) => JSON.stringify(value, null, 2);
const stamp = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
const time = (value) =>
  new Date(value).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
  });
const ops = new Map();
let disconnectedReason = "",
  connected = false,
  forms,
  model,
  active,
  busy = false,
  last,
  initial,
  originalKey,
  lastSubmittedKey,
  originalExample,
  sent,
  pendingBatch,
  batchResponse,
  timer;
const history = [];
const drafts = new Map();
const requestHint = () => "JSON · Yalnızca örnek veri kullan";
const bodyLimit = () => (active?.id === "library" ? 544 : maxBytes / 1024);
const uncertainBatch =
  "Sonuç belirsiz. Sayfayı kapatmadan önce gövdeyi ve anahtarları koruyun. Her anahtarı ayrı sorgulayın.";
const submission = () => active.id === "submit";
const hasBody = () => !!active?.requestBody;
const events = () => active.id === "events";
const hasId = () => active.path.includes("{id}");
const method = (op) =>
  node("span", op.method, "method " + op.method.toLowerCase());
function notice(message) {
  clearTimeout(timer);
  el("toast").textContent = message;
  el("toast").hidden = false;
  timer = setTimeout(() => (el("toast").hidden = true), 2300);
}
function warn(message = "") {
  if (disconnectedReason) message = disconnectedReason;
  if (
    active?.id === "batch" &&
    pendingBatch &&
    !message.includes(uncertainBatch)
  )
    message = [message, uncertainBatch].filter(Boolean).join(" ");
  el("alert").hidden = !message;
  el("alert").textContent = message;
}
function lines() {
  const count = el("json").value.slice(0, 32768).split("\n").length;
  el("numbers").textContent = Array.from(
    { length: count },
    (_, i) => i + 1,
  ).join("\n");
  el("numbers").scrollTop = el("json").scrollTop;
}
function tokenClass(value, next) {
  if (next === ":") return "key";
  return value.startsWith('"') ? "val" : "num";
}
function showJSON(result, str) {
  // json() has already serialized the response. Match complete quoted strings
  // first, then unquoted primitives (including signed exponents). Render as text.
  const pattern = /"(?:\\.|[^"\\])*"|[\w.+-]+/g;
  let start = 0;
  for (const match of str.matchAll(pattern)) {
    result.append(str.slice(start, match.index));
    const next = match.index + match[0].length;
    result.append(node("span", match[0], tokenClass(match[0], str[next])));
    start = next;
  }
  result.append(str.slice(start));
}

function showResponse(id) {
  const result = el("result");
  result.replaceChildren();
  if (id === "checks") {
    for (const { description, pass } of last.checks) {
      result.append(
        node(
          "span",
          (pass ? "✓ " : "✕ ") + description + "\n",
          pass ? "val" : "failed-check",
        ),
      );
    }
  } else if (last.invalidBatch && id !== "meta") result.textContent = last.data;
  else showJSON(result, json(id === "meta" ? last.headers : last.data));
  result.scrollTop = 0;
}
function tab(group, id) {
  for (const btn of el(group).querySelectorAll("[data-view]")) {
    const selected = btn.dataset.view === id;
    btn.setAttribute("aria-pressed", String(selected));
    if (group === "inputTabs") el(btn.dataset.view).hidden = !selected;
  }
  if (group === "inputTabs") {
    el("format").hidden = id !== "params" || !hasBody();
    syncSender();
    lines();
  } else if (last) showResponse(id);
}
function route() {
  let path = active.path;
  if (hasId() && el("messageId").value.trim())
    path = path.replace(
      "{id}",
      encodeURIComponent(el("messageId").value.trim()),
    );
  if (events()) {
    const query = new URLSearchParams({ limit: el("limit").value });
    if (el("after").value.trim()) query.set("after", el("after").value.trim());
    path += "?" + query;
  }
  if (active.id === "template")
    path = path
      .replace("{key}", encodeURIComponent(el("templateKey").value))
      .replace(
        "{contractVersion}",
        encodeURIComponent(el("contractVersion").value),
      );
  if (active.id === "templates") {
    const q = new URLSearchParams();
    if (el("prefix").value) q.set("q", el("prefix").value);
    if (el("nextTemplate").value) q.set("after", el("nextTemplate").value);
    if (q.size) path += "?" + q;
  }
  el("path").textContent = path;
  return path;
}
function example() {
  const name = el("example").value;
  const body = structuredClone(
    active.requestBody.content["application/json"].examples[name].value,
  );
  if (active.id === "lookup" || active.id === "cancelSubmission")
    body.key = lastSubmittedKey || body.key;
  if (active.id === "batch")
    for (const item of body.items) {
      item.key = crypto.randomUUID();
      item.message.expiresAt = stamp(Date.now() + 600000);
    }
  if (body.to) body.expiresAt = stamp(Date.now() + 600000);
  return json(body);
}
function mayReplace() {
  return (
    !(
      sent ||
      el("json").value !== initial ||
      (submission() && el("intent").value !== originalKey) ||
      el("media").selectedIndex !== 0
    ) ||
    confirm(
      "Gönderim gövdesi ve anahtar değişecek. Sonuç belirsizse aynı anahtar ve gövdeyle tekrar deneyin. Yeni istek oluşturulsun mu?",
    )
  );
}
function syncSender() {
  if (el("sender").hidden) return;
  try {
    const value = JSON.parse(el("json").value).sender;
    el("sender").value = value
      ? JSON.stringify({ profile: value.profile, address: value.address })
      : "";
  } catch {
    el("sender").selectedIndex = -1;
  }
}
function newRequest() {
  originalExample = el("example").value;

  el("media").selectedIndex = 0;
  el("media").dispatchEvent(new Event("input"));
  initial = example();
  sent = false;
  if (active.id === "batch") {
    pendingBatch = undefined;
    batchResponse = undefined;
  }
  el("json").value = initial;
  syncSender();
  el("json").scrollTop = el("json").scrollLeft = 0;
  if (submission()) originalKey = el("intent").value = crypto.randomUUID();
  el("requestNote").textContent = requestHint();
  tab("inputTabs", "params");
  resetResponse();
  warn();
}
function schema() {
  const area = el("schema");
  area.replaceChildren(
    node("strong", active.id),
    node("p", active.description ?? active.summary),
  );
  const resolve = (obj) =>
    obj.$ref
      ? obj.$ref
          .split("/")
          .slice(1)
          .reduce(
            (v, k) => v[k.replaceAll("~1", "/").replaceAll("~0", "~")],
            model.spec,
          )
      : obj;
  if (active.requestBody) {
    const shape = resolve(
      active.requestBody.content["application/json"].schema,
    );
    area.append(node("strong", "İstek alanları"));
    for (const [k, field] of Object.entries(shape.properties ?? {})) {
      const kind = field.$ref?.split("/").at(-1) ?? field.type ?? "object";
      area.append(
        node(
          "p",
          k + " · " + kind + (shape.required?.includes(k) ? " · zorunlu" : ""),
        ),
      );
    }
  }
  for (const param of active.parameters ?? []) {
    const p = resolve(param);
    area.append(node("strong", p.name), node("pre", json(resolve(p.schema))));
  }
  area.append(node("strong", "HTTP yanıtları"));
  for (const [status, response] of Object.entries(active.responses)) {
    area.append(
      node(
        "p",
        status +
          " · " +
          (response.description ?? resolve(response).description),
      ),
    );
  }
}
function resetResponse() {
  last = null;
  el("empty").hidden = false;
  el("result").hidden = true;
  el("result").replaceChildren();
  el("metrics").replaceChildren();
  el("actions").replaceChildren();
  if (active?.id === "templates")
    el("forTemplates").replaceChildren(
      node("strong", "Yayımlanmış şablonlar"),
      node("p", active.description),
    );
  el("checksTab").disabled = true;
  el("checksTab").textContent = "Testler";
  el("checksTab").classList.remove("failed-check");
  el("copyResult").disabled = true;
  el("emptyTitle").textContent = busy
    ? "İstek gönderiliyor…"
    : "Henüz yanıt yok";
  el("emptyHint").textContent = busy
    ? "Yerel API yanıtı bekleniyor."
    : "Yanıtı görmek için bir istek gönder.";
  el("status").textContent = busy ? "Bekleniyor" : "İstek bekleniyor";
  tab("outputTabs", "body");
}
function markCurrentOperation(id) {
  for (const item of el("operations").children) {
    if (item.dataset.op === id) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
}
function restoreDraft(id) {
  el("example").replaceChildren();
  for (const [name, label] of Object.entries(
    active["x-hodeconnect-console"].examples,
  ))
    el("example").add(new Option(label, name));
  const saved = drafts.get(id);
  if (
    saved &&
    ((id !== "lookup" && id !== "cancelSubmission") ||
      saved.value !== saved.initial)
  ) {
    ({ initial, sent, originalExample } = saved);
    el("example").value = originalExample;
    el("json").value = saved.value;
    syncSender();
    lines();
  } else newRequest();
}
function select(id) {
  if (busy) return;
  if (hasBody())
    drafts.set(active.id, {
      value: el("json").value,
      initial,
      sent,
      originalExample,
    });
  active = ops.get(id);
  forms.select(active);
  el("title").textContent = active.summary;
  el("description").textContent = active["x-hodeconnect-console"].hint;
  markCurrentOperation(id);
  el("method").className = method(active).className;
  el("method").textContent = active.method;
  el("paramTab").textContent = hasBody() ? "Gövde" : "Parametreler";
  el("example").hidden =
    el("editor").hidden =
    el("fresh").hidden =
    el("postHeaders").hidden =
      !hasBody();
  el("fields").hidden = hasBody();
  el("sender").hidden = !["submit", "validate"].includes(id);
  el("intentFields").hidden = !submission();
  el("templateDetail").hidden = id !== "template";
  el("templateFilters").hidden = id !== "templates";
  if (hasBody()) restoreDraft(id);

  el("forId").hidden = !hasId();
  el("forCaps").hidden = !["capabilities", "extensions"].includes(id);
  el("forCaps").querySelector("p").textContent =
    id === "extensions"
      ? "Bu anahtarın toplu gönderim ve olay bildirimi izinlerini sorgulayın."
      : "Gönderici profillerini, şablonları, yetkileri ve kullanım sınırlarını görmek için isteği gönder.";
  el("forTemplates").hidden = id !== "templates";
  el("forEvents").hidden = !events();
  let submissionHint = sent ? "Aynı istek aynı mesajı döndürür" : requestHint();
  if (id === "batch")
    submissionHint = "Her öğenin anahtarı kendi gövdesindedir";
  el("requestNote").textContent = hasBody() ? submissionHint : "Gövdesiz istek";
  route();
  tab("inputTabs", "params");
  schema();
  resetResponse();
  if (id === "batch" && batchResponse) return show(batchResponse);
  if (id === "batch") recoveryActions();
  warn();
}
function action(label, work) {
  const button = node("button", label, "text");
  button.onclick = work;
  el("actions").append(button);
  return button;
}
function showTemplates(items) {
  const target = el("forTemplates");
  target.replaceChildren();
  if (!items?.length)
    target.append(
      node(
        "p",
        "Henüz etkin yayın yok. Şablonları yönet bölümünden taslağı önizleyip yayımlayın.",
      ),
    );
  for (const item of items ?? []) {
    const card = node("div", "", "template-card");
    card.append(
      node("strong", item.key + " · " + item.contractVersion),
      node("p", "İçerik " + item.contentVersion),
      node("pre", json(item.variables)),
    );
    const button = node("button", "Ayrıntılar", "text");
    button.setAttribute(
      "aria-label",
      "Ayrıntılar · " + item.key + " · " + item.contractVersion,
    );
    button.onclick = () => {
      el("templateKey").value = item.key;
      el("contractVersion").value = item.contractVersion;
      select("template");
      execute(true);
    };
    card.append(button);
    target.append(card);
  }
}
function messageActions(data) {
  const choices = data.recipients?.map((r) => [
    r.role.toUpperCase() + " " + (r.index + 1),
    { id: r.messageId, state: r.state },
  ]) ?? [["Mesaj", data]];
  let selected = choices[0][1];
  el("messageId").value = selected.id;
  if (choices.length > 1) {
    const picker = node("select", "");
    picker.setAttribute("aria-label", "İzlenecek alıcı");
    for (const [name, item] of choices) picker.add(new Option(name, item.id));
    picker.onchange = () => {
      selected = choices[picker.selectedIndex][1];
      el("messageId").value = selected.id;
      el("status").textContent = selected.state;
      cancel.hidden = !canCancel();
    };
    el("actions").append(picker);
  }
  const next = (id, send) => {
    el("messageId").value = selected.id;
    select(id);
    if (send) execute(true);
    else el("run").focus();
  };
  const canCancel = () =>
    ["scheduled", "queued", "retry_wait", "dispatching"].includes(
      selected.state,
    ) && !selected.cancellationRequested;
  const cancel = action("İptale geç", () => next("cancel", false));
  cancel.hidden = !canCancel();
  action("Durumu sorgula", () => next("status", true));
  if (active.id !== "delivery")
    action("Teslimat kanıtı", () => next("delivery", true));
}
function showError(status, data, headers) {
  let help = active.responses[status]?.description;
  if (status === 502) {
    help = submission()
      ? "Gönderimin sonucu bilinmiyor. Bağlantıyı kontrol et ve aynı anahtar ve gövdeyle tekrar dene."
      : "Yanıt alınamadı. Bağlantıyı kontrol edip aynı isteği tekrar dene.";
  }
  if (active.id === "batch" && pendingBatch) help = uncertainBatch;
  if (status < 400) return warn();
  let message = help ?? "İstek tamamlanamadı.";
  if (data.code) message += " · " + data.code;
  if (data.requestId) message += " · " + data.requestId;
  if (data.field) message += " Alan · " + data.field;
  if (headers["retry-after"])
    message += " " + headers["retry-after"] + " saniye bekle.";
  warn(message);
}
function inspectBatch(raw, body, status) {
  const items = batchItems(body);
  const keys = items.map((x) => x.key);
  try {
    const data = JSON.parse(raw);
    if (
      status === 200 &&
      data &&
      Object.keys(data).length === 1 &&
      validBatch(data.results, items)
    )
      return { data, keys, invalidBatch: false };
    if (status >= 400 && typeof data?.code === "string")
      return { data, keys, invalidBatch: false };
  } catch {
    /* Display the untrusted response as text only. */
  }
  return { data: raw, keys, invalidBatch: true };
}
function lookupItem(key) {
  select("lookup");
  el("json").value = json({ key });
  lines();
  el("run").focus();
}
function lookupAction(key, index) {
  const short = key.length > 28 ? key.slice(0, 10) + "…" + key.slice(-8) : key;
  const lookup = action(index + 1 + ". " + short + " · Sorgula", () =>
    lookupItem(key),
  );
  lookup.title = key;
  lookup.setAttribute("aria-label", index + 1 + ". öğeyi sorgula " + key);
  lookup.classList.add("batch-key");
}
function recoveryActions() {
  if (pendingBatch)
    batchItems(pendingBatch).forEach((item, index) =>
      lookupAction(item.key, index),
    );
}
function showBatch(entry) {
  const { status, data } = entry;
  if (status !== 200) return recoveryActions();

  const accepted = data.results.filter((r) => r.status === 202).length;
  el("status").textContent =
    accepted + " / " + data.results.length + " kabul edildi";
  for (const result of data.results) {
    const key = entry.keys[result.index];
    const title = result.index + 1 + ". öğe · ";
    if (result.receipt) {
      const open = action(
        title + result.receipt.recipients.length + " alıcı",
        () => {
          el("actions").replaceChildren();
          messageActions(result.receipt);
          action("Tüm öğelere dön", () => {
            show(entry);
            el("actions").querySelectorAll(".batch-key")[result.index].focus();
          }).focus();
        },
      );
      open.title = key;
    } else {
      el("actions").append(
        node(
          "span",
          [
            title + result.code,
            result.field,
            result.retryAfter && result.retryAfter + " sn bekleyin",
          ]
            .filter(Boolean)
            .join(" · "),
          "tag failed",
        ),
      );
    }
    lookupAction(key, result.index);
  }
}
function show(entry) {
  last = entry;
  const { status, ms, size, data, headers } = entry;
  el("metrics").replaceChildren(
    node("span", status, "tag " + (status < 300 ? "success" : "failed")),
    node("span", ms + " ms"),
    node("span", size + " B"),
  );
  el("empty").hidden = true;
  el("result").hidden = false;
  el("copyResult").disabled = false;
  if (entry.checks.length) {
    const passed = entry.checks.filter((row) => row.pass).length;
    el("checksTab").disabled = false;
    el("checksTab").textContent =
      "Testler " + passed + "/" + entry.checks.length;
    el("checksTab").classList.toggle(
      "failed-check",
      passed < entry.checks.length,
    );
  }
  tab("outputTabs", "body");
  el("status").textContent =
    data?.state ??
    data?.code ??
    (events() ? data.items?.length + " olay" : "Başarılı");
  el("actions").replaceChildren();
  if (entry.invalidBatch) {
    recoveryActions();
    el("status").textContent = "Yanıt doğrulanamadı";
    el("metrics").firstChild.className = "tag failed";
    warn(
      "HTTP yanıtı eksik veya sözleşmeyle uyuşmuyor. İstek kimliğini ve yanıtı inceleyin.",
    );
    return;
  }
  if (active.id === "batch") showBatch(entry);
  if (status === 200 && active.id === "templates") {
    showTemplates(data.templates);
    el("params").scrollTop = 0;
    tab("inputTabs", "params");
  }
  if (status === 202 || (status === 200 && (hasId() || data.recipients))) {
    messageActions(data);
  }
  if (events() && data.items?.length && data.nextCursor) {
    action("Sonraki sayfa →", () => {
      el("after").value = data.nextCursor;
      execute(true);
    });
  }
  showError(status, data, headers);
}
function displayHistory() {
  const list = el("history");
  list.replaceChildren();
  el("clear").hidden = !history.length;
  for (const entry of history) {
    const item = node("div", "", "history-item");
    item.append(
      node(
        "span",
        entry.status,
        "tag " +
          (entry.status < 300 && !entry.invalidBatch ? "success" : "failed"),
      ),
      node("span", ops.get(entry.op).summary),
      node("time", time(entry.at)),
    );
    list.append(item);
  }
}
async function request(path, options = {}) {
  const headers = { "X-HodeConnect-Demo": "1", ...options.headers };
  return fetch(path, {
    ...options,
    headers,
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
}
function prepareSubmission() {
  if (!/^[a-zA-Z0-9_-]{16,96}$/.test(el("intent").value)) {
    tab("inputTabs", "headers");
    el("intent").focus();
    return warn("Anahtar 16–96 harf, rakam, alt çizgi veya tire içermeli.");
  }

  if (new Blob([el("json").value]).size > bodyLimit() * 1024)
    return warn("İstek gövdesi " + bodyLimit() + " KiB sınırını aşıyor.");
  if (!sent && forms.canRefresh(el("intent").value, el("json").value, initial))
    el("json").value = initial = example();
  return true;
}
function applyRules(followup) {
  if (submission() && !prepareSubmission()) return;
  let applied;
  try {
    let pin;
    if (followup) pin = events() ? "params.after" : "params.messageId";
    applied = forms.apply(submission(), pin);
    route();
    lines();
    if (applied.changedTarget) {
      resetResponse();
      tab("inputTabs", "params");
      return warn(
        "Betik mesaj kimliğini değiştirdi. Yeni kimliği doğrulayıp Gönder’e bas veya Betikler sekmesinden kuralı kaldır.",
      );
    }
  } catch (error) {
    tab("inputTabs", error.bodyError ? "params" : "scripts");
    if (error.bodyError) el("json").focus();
    return warn(error.message);
  }
  return applied;
}
function validTemplate() {
  const key = el("templateKey"),
    version = el("contractVersion");
  const invalidKey = !/^[a-z][a-z0-9_-]{0,63}$/.test(key.value);
  if (
    invalidKey ||
    !/^[1-9]\d{0,9}$/.test(version.value) ||
    Number(version.value) > 2147483647
  ) {
    tab("inputTabs", "params");
    (invalidKey ? key : version).focus();
    return warn(
      "Şablon anahtarını ve 1 ile 2147483647 arasındaki sözleşme sürümünü kontrol et.",
    );
  }
  return true;
}
function requestOptions() {
  const options = {
    method: active.method,
    headers: { Accept: el("accept").value },
  };
  if (active.id === "template" && !validTemplate()) return;
  if (
    hasId() &&
    !/^msg_[a-zA-Z0-9_-]{16,64}$/.test(el("messageId").value.trim())
  ) {
    tab("inputTabs", "params");
    el("messageId").focus();
    return warn("Önce bir mesaj gönder veya geçerli bir mesaj kimliği gir.");
  }
  if (
    events() &&
    (!/^([1-9]\d?|100)$/.test(el("limit").value) ||
      (el("after").value.trim() &&
        !/^[A-Za-z0-9_-]{16,512}$/.test(el("after").value.trim())))
  ) {
    tab("inputTabs", "params");
    return warn(
      "Sayfa boyutu 1 ile 100 arasında olmalı. İmleç için önceki yanıttaki nextCursor değerini kullan.",
    );
  }
  if (hasBody()) {
    if (new Blob([el("json").value]).size > bodyLimit() * 1024)
      return warn("İstek gövdesi " + bodyLimit() + " KiB sınırını aşıyor.");
    try {
      JSON.parse(el("json").value);
    } catch {
      tab("inputTabs", "params");
      el("json").focus();
      return warn("JSON geçersiz. Tırnakları ve virgülleri kontrol et.");
    }
    options.body = el("json").value;
    options.headers = {
      ...options.headers,
      "Content-Type": el("media").value,
      ...(submission() && { "Idempotency-Key": el("intent").value }),
    };
    if (
      active.id === "batch" &&
      pendingBatch &&
      options.body !== pendingBatch
    ) {
      el("json").value = pendingBatch;
      return warn(
        "Belirsiz isteğin özgün gövdesi geri yüklendi. Betiği ve öğeleri kontrol edin. Farklı gönderim için yeni istek oluşturun.",
      );
    }
    if (submission()) {
      lastSubmittedKey = el("intent").value;
      sent = true;
      el("requestNote").textContent = "Aynı istek aynı makbuzu döndürür";
    }
  }
  return options;
}
function execute(followup = false) {
  sendRequest(followup).catch(() => {
    warn("İstek tamamlanamadı. Sonucu kontrol etmeden yeni anahtar üretme.");
  });
}
function prepareSend(followup) {
  const prior = el("json").value;
  const original = initial;
  if (hasBody()) {
    try {
      JSON.parse(prior);
    } catch {
      tab("inputTabs", "params");
      el("json").focus();
      return warn("JSON geçersiz. Tırnakları ve virgülleri kontrol et.");
    }
  }
  const applied = applyRules(followup);
  if (!applied) return;
  const options = requestOptions();
  if (!options) {
    if (hasBody()) {
      applied.undo();
      el("json").value = (active.id === "batch" && pendingBatch) || prior;
      initial = original;
      lines();
      route();
    }
    return;
  }
  if (active.id === "batch") {
    sent = true;
    batchResponse = undefined;
    el("requestNote").textContent = "Her öğenin anahtarı kendi gövdesindedir";
  }
  applied.commit();
  return { applied, options };
}
function recordResponse(response, raw, ms, options, applied, previous) {
  const isBatch = active.id === "batch";
  const { data, keys, invalidBatch } = isBatch
    ? inspectBatch(raw, options.body, response.status)
    : { data: JSON.parse(raw) };
  if (isBatch && !invalidBatch) {
    if (response.status === 200) pendingBatch = undefined;
    else if ([400, 413, 415, 429].includes(response.status))
      pendingBatch = previous;
  }
  const headers = Object.fromEntries(
    [...response.headers].filter(([name]) =>
      ["location", "retry-after", "x-request-id", "content-type"].includes(
        name,
      ),
    ),
  );

  const entry = {
    invalidBatch,
    keys,
    checks: invalidBatch
      ? []
      : forms.check(applied.program, {
          status: response.status,
          body: data,
          headers,
        }),
    status: response.status,
    ms,
    data,
    headers,
    size: new Blob([raw]).size,
  };
  if (isBatch) batchResponse = entry;
  show(entry);
  history.unshift({
    op: active.id,
    invalidBatch,
    status: response.status,
    at: Date.now(),
  });
  history.length = Math.min(history.length, 6);
  displayHistory();
}
function showNetworkFailure(isBatch) {
  signalConnection(false);
  el("emptyTitle").textContent = "Yanıt alınamadı";
  el("emptyHint").textContent = "Yerel konsol bağlantısını kontrol et.";
  el("status").textContent = "Bağlantı hatası";
  if (isBatch) {
    recoveryActions();
    warn(uncertainBatch);
  } else
    warn(
      submission()
        ? "İstek sonucu bilinmiyor. Aynı anahtar ve gövdeyle yeniden denemek için konsol bağlantısını kontrol et."
        : "İstek sonucu bilinmiyor. Konsol bağlantısını kontrol edip sayfayı yenile.",
    );
}
async function sendRequest(followup) {
  if (!connected || busy || !active) return;
  warn();
  const prepared = prepareSend(followup);
  if (!prepared) return;
  const { applied, options } = prepared;
  const isBatch = active.id === "batch";
  const previous = pendingBatch;
  if (isBatch) pendingBatch = options.body;
  busy = true;
  resetResponse();
  const controls = document.querySelectorAll(
    "nav button,select,#scripts button,#run,#fresh,input,textarea,#newKey,#format",
  );
  const focus = document.activeElement;
  const enabled = Array.from(controls).filter((c) => !c.disabled);
  enabled.forEach((c) => (c.disabled = true));
  const start = performance.now();
  try {
    const response = await request(route(), options);
    const raw = await response.text();
    const ms = Math.round(performance.now() - start);
    recordResponse(response, raw, ms, options, applied, previous);
    if (response.status === 401) disconnect();
    else if (connected) signalConnection(response.status !== 502);
    if (response.ok && matchMedia("(max-width:760px)").matches)
      el(active.id === "templates" ? "forTemplates" : "result")
        .closest(".panel")
        .scrollIntoView({ block: "start" });
  } catch {
    showNetworkFailure(isBatch);
  } finally {
    busy = false;
    enabled.forEach((c) => (c.disabled = false));
    el("run").disabled = !connected;
    if (document.activeElement === document.body && enabled.includes(focus))
      focus.focus({ preventScroll: true });
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notice("Panoya kopyalandı");
  } catch {
    notice("Kopyalanamadı. Tarayıcının pano iznini kontrol et.");
  }
}
function connect() {
  forms = setupForms(el, json, () => {
    if (active?.id === "batch") batchResponse = undefined;
    resetResponse();
    warn();
  });
  el("openGuide").disabled = false;
  el("openGuide").onclick = () =>
    openGuide({
      op: active,
      common: model.spec["x-hodeconnect-console"],
      example: hasBody() ? JSON.parse(example()) : undefined,
      node,
    });
  el("closeGuide").onclick = () => el("guide").close();
  el("run").onclick = () => execute();
  el("example").onchange = () => {
    if (!mayReplace()) {
      el("example").value = originalExample;
      return;
    }
    newRequest();
  };
  el("fresh").onclick = () => {
    if (mayReplace()) newRequest();
  };
  el("newKey").onclick = () => {
    if (
      sent &&
      !confirm("Yeni anahtar ayrı bir gönderim başlatabilir. Devam edilsin mi?")
    )
      return;
    el("intent").value = crypto.randomUUID();
    sent = false;
    el("requestNote").textContent = "Yeni anahtar · Ayrı bir gönderim";
    warn();
    resetResponse();
    notice("Yeni anahtar hazır");
  };
  el("intent").oninput = resetResponse;
  el("json").oninput = () => {
    if (active.id === "batch") batchResponse = undefined;
    lines();
    if (last) resetResponse();
  };
  el("json").onscroll = () => (el("numbers").scrollTop = el("json").scrollTop);
  for (const name of [
    "messageId",
    "limit",
    "after",
    "templateKey",
    "contractVersion",
    "prefix",
    "nextTemplate",
  ])
    el(name).oninput = () => {
      resetResponse();
      route();
    };
  el("format").onclick = () => {
    if (new Blob([el("json").value]).size > bodyLimit() * 1024)
      return warn("İstek gövdesi " + bodyLimit() + " KiB sınırını aşıyor.");
    try {
      el("json").value = json(JSON.parse(el("json").value));
      lines();
      warn();
    } catch {
      warn("Bu metin geçerli bir JSON olarak biçimlendirilemedi.");
    }
  };
  el("copyUrl").onclick = () => copy(model.api + route());
  el("copyResult").onclick = () => copy(el("result").textContent);
  el("clear").onclick = () => {
    history.length = 0;
    displayHistory();
  };
  for (const group of ["inputTabs", "outputTabs"])
    for (const btn of el(group).querySelectorAll("[data-view]"))
      btn.onclick = () => tab(group, btn.dataset.view);
  el("shortcut").textContent = /Mac/.test(navigator.platform)
    ? "⌘ ↵"
    : "Ctrl ↵";
  document.addEventListener("keydown", (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key === "Enter" &&
      !e.repeat &&
      !el("guide").open &&
      !el("run").disabled
    ) {
      e.preventDefault();
      execute();
    }
  });
}
function buildOperations() {
  for (const [path, methods] of Object.entries(model.spec.paths)) {
    for (const [verb, entry] of Object.entries(methods)) {
      if (entry.operationId && entry["x-hodeconnect-console"])
        ops.set(entry.operationId, {
          ...entry,
          responses: Object.fromEntries(
            Object.entries(entry.responses).map(([status, value]) => [
              status,
              value.$ref
                ? model.spec.components.responses[value.$ref.split("/").at(-1)]
                : value,
            ]),
          ),
          parameters: [
            ...(methods.parameters ?? []),
            ...(entry.parameters ?? []),
          ],
          id: entry.operationId,
          path,
          method: verb.toUpperCase(),
        });
    }
  }
  for (const [id, op] of ops) {
    const button = node("button", "");
    button.dataset.op = id;
    button.title = op.method + " " + op.path;
    button.append(method(op), node("span", op.summary));
    button.onclick = () => {
      if (connected) select(id);
    };
    el("operations").append(button);
  }
}
async function start() {
  const configuration = await fetch("/model.json", {
    credentials: "omit",
    redirect: "error",
  });
  model = await configuration.json();
  if (model.code === "demo_contract_invalid")
    return disconnect(
      "OpenAPI konsol dosyası geçersiz. contracts/v2.console.json dosyasını kontrol edip sayfayı yenile.",
    );
  const common = model.spec["x-hodeconnect-console"];
  el("scriptHelp").replaceChildren(
    ...common.help.map((line) => node("p", line)),
  );
  el("base").textContent = model.api;
  el("version").textContent = "v" + model.spec.info.version;
  buildOperations();
  const response = await request(ops.get("capabilities").path);
  if (response.status === 401) return disconnect();
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const hint = retry
      ? retry + " saniye bekle ve sayfayı yenile."
      : "Konsol bağlantısını kontrol edip sayfayı yenile.";
    return disconnect(
      "Yetkiler okunamadı (HTTP " + response.status + "). " + hint,
    );
  }
  const data = await response.json();
  if (
    data.scope !== "hodetech/sample/backend/development" ||
    data.apiVersion !== 2
  )
    throw new Error("Beklenmeyen uygulama kapsamı.");
  connect();
  select("submit");
  const sender = el("sender");
  sender.add(new Option("Varsayılan gönderici", ""));
  for (const item of data.senders)
    sender.add(
      new Option(
        item.profile + " · " + item.address + " · " + item.class,
        JSON.stringify({ profile: item.profile, address: item.address }),
      ),
    );
  sender.onchange = () => {
    try {
      const value = JSON.parse(el("json").value);
      if (sender.value) value.sender = JSON.parse(sender.value);
      else delete value.sender;
      el("json").value = json(value);
      el("json").dispatchEvent(new Event("input"));
    } catch {
      warn("Önce JSON biçimini düzeltin.");
    }
  };
  connected = true;
  el("run").disabled = false;
  signalConnection(true);
  el("expiry").textContent = "Oturum sonu · " + time(data.credentialExpiresAt);
  const expires = Date.parse(data.credentialExpiresAt);
  function checkExpiry() {
    const remaining = expires - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return disconnect();
    setTimeout(checkExpiry, Math.min(remaining, 2147483647));
  }
  checkExpiry();
}
function signalConnection(ok) {
  el("connection").textContent = ok ? "Bağlı" : "Çevrimdışı";
  el("connection").className = "connection " + (ok ? "ok" : "bad");
}
function disconnect(message) {
  message ??=
    "Oturum sona erdi. Kullandığınız demoyu (pnpm demo:ui veya pnpm demo:portal) yeniden başlatıp sayfayı yenileyin.";
  disconnectedReason = message;
  connected = false;
  el("run").disabled = true;
  signalConnection(false);
  warn(message);
}
window.addEventListener("beforeunload", (e) => {
  if (pendingBatch) {
    e.preventDefault();
  }
});
try {
  await start();
} catch {
  disconnect("Konsol bağlantısı yok. Terminali kontrol edip sayfayı yenile.");
}
