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
  originalExample,
  chosen,
  applicationContext,
  sent,
  timer;
const history = [];
let consoleSession;
const requestHint = () =>
  model?.amazon
    ? "JSON · to.address alanına SES’te doğrulanmış bir alıcı gir"
    : "JSON · Yalnızca örnek veri kullan";
const submission = () => active.id === "submitMessage";
const events = () => active.id === "listEvents";
const hasId = () => active.path.includes("{messageId}");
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
  } else {
    showJSON(result, json(id === "meta" ? last.headers : last.data));
  }
  result.scrollTop = 0;
}
function tab(group, id) {
  for (const btn of el(group).querySelectorAll("[data-view]")) {
    const selected = btn.dataset.view === id;
    btn.setAttribute("aria-pressed", String(selected));
    if (group === "inputTabs") el(btn.dataset.view).hidden = !selected;
  }
  if (group === "inputTabs") {
    el("format").hidden = id !== "params" || !submission();
    lines();
  } else if (last) showResponse(id);
}
function route() {
  let path = active.path;
  if (hasId() && el("messageId").value.trim())
    path = path.replace(
      "{messageId}",
      encodeURIComponent(el("messageId").value.trim()),
    );
  if (events()) {
    const query = new URLSearchParams({ limit: el("limit").value });
    if (el("after").value.trim()) query.set("after", el("after").value.trim());
    path += "?" + query;
  }
  el("path").textContent = path;
  return path;
}
function example() {
  const name = el("example").value;
  const body = structuredClone(
    active.requestBody.content["application/json"].examples[name].value,
  );
  body.channel = "email";
  if (typeof body.sender === "string") {
    body.sender = { ...applicationContext, profile: body.sender };
  }
  const primary = model.senderDefaults?.[body.sender.profile];
  if (primary) body.sender.address = primary;
  if (chosen) {
    body.sender = chosen.sender;
    body.template.locale = chosen.locale;
    if (chosen.content) body.template.content = chosen.content;
  }
  const now = Date.now();
  if (body.template.key === "renewal-reminder") {
    body.sendAt = stamp(now + 300000);
    body.template.variables.renewalDate = stamp(now + 86400000).slice(0, 10);
  }
  body.expiresAt = stamp(
    now + (body.template.key === "sign-in-code" ? 240000 : 600000),
  );
  return json(body);
}
function mayReplace() {
  return (
    !(
      sent ||
      el("json").value !== initial ||
      el("intent").value !== originalKey ||
      el("media").selectedIndex !== 0
    ) ||
    confirm(
      "Gönderim gövdesi ve anahtar değişecek. Sonuç belirsizse aynı anahtar ve gövdeyle tekrar deneyin. Yeni istek oluşturulsun mu?",
    )
  );
}
function newRequest(template) {
  originalExample = el("example").value;
  chosen = template;
  el("media").selectedIndex = 0;
  el("media").dispatchEvent(new Event("input"));
  initial = example();
  sent = false;
  el("json").value = initial;
  el("json").scrollTop = el("json").scrollLeft = 0;
  originalKey = el("intent").value = crypto.randomUUID();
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
    for (const [k, field] of Object.entries(shape.properties)) {
      const kind = field.$ref?.split("/").at(-1) ?? field.type ?? "object";
      area.append(
        node(
          "p",
          k + " · " + kind + (shape.required.includes(k) ? " · zorunlu" : ""),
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
  if (active?.id === "listTemplates")
    el("forTemplates").replaceChildren(
      node("strong", "Parametre gerekmiyor"),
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
function select(id) {
  if (busy) return;
  active = ops.get(id);
  forms.select(active);
  el("title").textContent = active.summary;
  el("description").textContent = active["x-hodeconnect-console"].hint;
  for (const item of el("operations").children) {
    if (item.dataset.op === id) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  el("method").className = method(active).className;
  el("method").textContent = active.method;
  el("paramTab").textContent = submission() ? "Gövde" : "Parametreler";
  el("example").hidden =
    el("editor").hidden =
    el("fresh").hidden =
    el("postHeaders").hidden =
      !submission();
  el("fields").hidden = submission();
  el("forId").hidden = !hasId();
  el("forCaps").hidden = id !== "getCapabilities";
  el("forTemplates").hidden = id !== "listTemplates";
  el("forEvents").hidden = !events();
  const submissionHint = sent
    ? "Aynı istek aynı mesajı döndürür"
    : requestHint();
  el("requestNote").textContent = submission()
    ? submissionHint
    : "Gövdesiz istek";
  route();
  tab("inputTabs", "params");
  schema();
  resetResponse();
  warn();
}
function action(label, work) {
  const button = node("button", label, "text");
  button.onclick = work;
  el("actions").append(button);
  return button;
}
function variableLimit(rule) {
  if (rule.minimum !== undefined) return rule.minimum + "–" + rule.maximum;
  return rule.maxLength ? "en çok " + rule.maxLength + " karakter" : null;
}
function addVariables(card, item) {
  for (const [name, rule] of Object.entries(item.variables.properties)) {
    const line = node("div", "");
    const constraints =
      rule.enum?.join(" / ") ??
      rule.const ??
      rule.format ??
      variableLimit(rule);
    line.append(
      node("code", name),
      node(
        "span",
        [
          active["x-hodeconnect-console"].variables?.[item.key + "." + name],
          { string: "metin", integer: "tam sayı" }[rule.type] ?? rule.type,
          constraints,
          item.variables.required.includes(name) ? "zorunlu" : null,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    card.append(line);
  }
}
function chooseSender(card, item) {
  if (!item.senderAddresses) return;
  const label = node("label", "Gönderen adresi");
  const input = node("select");
  input.add(new Option("Bir adres seçin", ""));
  for (const address of item.senderAddresses)
    input.add(new Option(address, address));
  input.required = true;
  label.append(input);
  card.append(label);
  return input;
}
function addExamples(card, item, examples) {
  const choice = chooseSender(card, item);
  for (const [name, { value }] of Object.entries(examples)) {
    const copies = value.to.cc || value.to.bcc;
    if (
      value.template.key !== item.key ||
      value.template.version !== item.version ||
      (copies && !item.maxCopiesPerList)
    )
      continue;
    const prepare = node(
      "button",
      copies ? "CC/BCC ile hazırla" : "İstek hazırla",
      "text",
    );
    prepare.onclick = () => {
      if (busy || !connected || !mayReplace()) return;
      if (choice && !choice.reportValidity()) return;
      el("example").value = name;
      select("submitMessage");
      newRequest(
        choice
          ? { ...item, sender: { ...item.sender, address: choice.value } }
          : item,
      );
      el("json").focus();
    };
    card.append(prepare);
  }
}
function showTemplates(templates) {
  const target = el("forTemplates");
  target.replaceChildren(
    node(
      "strong",
      templates.length ? "Etkin şablonlar" : "Etkin şablon bulunamadı",
    ),
  );
  const examples =
    ops.get("submitMessage").requestBody.content["application/json"].examples;
  for (const item of templates) {
    const card = node("section", "", "template-card");
    card.append(
      node("strong", item.key + " · v" + item.version + " · " + item.locale),
      node("small", item.owner),
      node(
        "p",
        item.sender.profile +
          " · " +
          (item.content
            ? item.content.id + " · içerik v" + item.content.version
            : item.revision) +
          (item.maxCopiesPerList
            ? " · CC ve BCC başına en çok " + item.maxCopiesPerList
            : " · Tek alıcı"),
      ),
    );
    addVariables(card, item);
    addExamples(card, item, examples);
    target.append(card);
  }
}
function messageActions(data) {
  let selected = data;
  if (data.copies) {
    const choices = [["Asıl", data]];
    for (const role of ["cc", "bcc"])
      data.copies[role].forEach((item, i) =>
        choices.push([role.toUpperCase() + " " + (i + 1), item]),
      );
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
    ["scheduled", "queued", "retry_wait"].includes(selected.state);
  const cancel = action("İptale geç", () => next("cancelMessage", false));
  cancel.hidden = !canCancel();
  action("Durumu sorgula", () => next("getMessage", true));
}
function showError(status, data, headers) {
  let help = active.responses[status]?.description;
  if (data.code === "recipient_not_allowed")
    help =
      "Üretimden ayrı SES sandbox hesabında doğrulanmış bir adres veya alan adı kullan. Yeni adresleri SES → Identities → Create identity ile doğruladıktan sonra pnpm sandbox komutunu yeniden çalıştır.";
  if (data.code === "ses_busy")
    help = "Bir gönderim zaten işleniyor. Önce o işlemin sonucunu kontrol et.";
  if (data.code === "ses_not_ready")
    help =
      "Gönderim kapalı. Terminaldeki AWS oturumunu, bekleyen işlemi ve kuyruk bağlantısını kontrol et.";
  if (status === 502) {
    help = submission()
      ? "Gönderimin sonucu bilinmiyor. Bağlantıyı kontrol et ve aynı anahtar ve gövdeyle tekrar dene."
      : "Yanıt alınamadı. Bağlantıyı kontrol edip aynı isteği tekrar dene.";
  }
  if (status < 400) return warn();
  let message = help ?? "İstek tamamlanamadı.";
  if (data.field) message += " Alan · " + data.field;
  if (headers["retry-after"])
    message += " " + headers["retry-after"] + " saniye bekle.";
  warn(message);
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
    data.state ??
    data.code ??
    (events() ? data.items.length + " olay" : "Başarılı");
  el("actions").replaceChildren();
  if (status === 200 && active.id === "listTemplates") {
    showTemplates(data.templates);
    el("params").scrollTop = 0;
    tab("inputTabs", "params");
  }
  if (status === 202 || (status === 200 && hasId())) {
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
        "tag " + (entry.status < 300 ? "success" : "failed"),
      ),
      node("span", ops.get(entry.op).summary),
      node("time", time(entry.at)),
    );
    list.append(item);
  }
}
async function request(path, options = {}) {
  const headers = { "X-HodeConnect-Demo": "1", ...options.headers };
  if (consoleSession) headers["X-HodeConnect-Session"] = consoleSession;
  return fetch(path, {
    ...options,
    headers,
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
}
function applyRules(followup) {
  if (submission()) {
    if (!/^[a-zA-Z0-9_-]{16,96}$/.test(el("intent").value)) {
      tab("inputTabs", "headers");
      el("intent").focus();
      return warn("Anahtar 16–96 harf, rakam, alt çizgi veya tire içermeli.");
    }

    if (new Blob([el("json").value]).size > 32768)
      return warn("İstek gövdesi 32 KiB sınırını aşıyor.");
    if (
      !sent &&
      forms.canRefresh(el("intent").value, el("json").value, initial)
    )
      el("json").value = initial = example();
  }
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
    tab("inputTabs", "scripts");
    return warn(error.message);
  }
  return applied;
}
function confirmSandbox(body) {
  const message = JSON.parse(body);
  if (message?.sendAt !== undefined || message?.replyTo !== undefined) {
    tab("inputTabs", "params");
    el("json").focus();
    return warn(
      "SES testinde sendAt ve replyTo kullanılamaz. Bu alanları kaldırın.",
    );
  }
  const target = message?.to;
  if (
    typeof target?.address !== "string" ||
    !target.address.trim() ||
    target.cc !== undefined ||
    target.bcc !== undefined
  ) {
    tab("inputTabs", "params");
    return warn(
      "to.address alanına test adresini gir. CC ve BCC kullanılamaz.",
    );
  }
  if (
    !confirm(
      "Amazon SES gerçek bir test e-postası gönderebilir.\n\n" +
        model.amazon.sender +
        " → " +
        target.address +
        "\n\nGönderimi onaylıyor musun?",
    )
  )
    return;
  return true;
}
function requestOptions() {
  const options = {
    method: active.method,
    headers: { Accept: el("accept").value },
  };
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
  if (submission()) {
    if (new Blob([el("json").value]).size > 32768)
      return warn("İstek gövdesi 32 KiB sınırını aşıyor.");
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
      "Idempotency-Key": el("intent").value,
    };
    if (model.amazon) {
      if (!confirmSandbox(options.body)) return;
      options.headers["X-HodeConnect-Confirm"] = "ses-sandbox";
    }
    sent = true;
    el("requestNote").textContent = "Aynı istek aynı mesajı döndürür";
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
  if (submission()) {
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
    if (submission()) {
      applied.undo();
      el("json").value = prior;
      initial = original;
      lines();
      route();
    }
    return;
  }
  applied.commit();
  return { applied, options };
}
async function sendRequest(followup) {
  if (!connected || busy || !active) return;
  warn();
  const prepared = prepareSend(followup);
  if (!prepared) return;
  const { applied, options } = prepared;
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
    const data = JSON.parse(raw);
    const headers = Object.fromEntries(
      [...response.headers].filter(([name]) =>
        ["location", "retry-after", "x-request-id", "content-type"].includes(
          name,
        ),
      ),
    );
    if (response.status === 202) el("messageId").value = data.id;
    show({
      checks: forms.check(applied.program, {
        status: response.status,
        body: data,
        headers,
      }),
      status: response.status,
      ms,
      data,
      headers,
      size: new Blob([raw]).size,
    });
    history.unshift({ op: active.id, status: response.status, at: Date.now() });
    history.length = Math.min(history.length, 6);
    displayHistory();
    if (response.status === 401) disconnect();
    else if (connected) signalConnection(response.status !== 502);
    if (response.ok && matchMedia("(max-width:760px)").matches)
      el(active.id === "listTemplates" ? "forTemplates" : "result")
        .closest(".panel")
        .scrollIntoView({ block: "start" });
  } catch {
    signalConnection(false);
    el("emptyTitle").textContent = "Yanıt alınamadı";
    el("emptyHint").textContent = "Yerel konsol bağlantısını kontrol et.";
    el("status").textContent = "Bağlantı hatası";
    warn(
      submission()
        ? "İstek sonucu bilinmiyor. Aynı anahtar ve gövdeyle yeniden denemek için konsol bağlantısını kontrol et."
        : "İstek sonucu bilinmiyor. Konsol bağlantısını kontrol edip sayfayı yenile.",
    );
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
    resetResponse();
    warn();
  });
  el("openGuide").disabled = false;
  el("openGuide").onclick = () =>
    openGuide({
      op: active,
      common: model.spec["x-hodeconnect-console"],
      example: submission() ? JSON.parse(example()) : undefined,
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
    if (mayReplace()) newRequest(chosen);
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
    lines();
    if (last) resetResponse();
  };
  el("json").onscroll = () => (el("numbers").scrollTop = el("json").scrollTop);
  for (const name of ["messageId", "limit", "after"])
    el(name).oninput = () => {
      resetResponse();
      route();
    };
  el("format").onclick = () => {
    if (el("json").value.length > 32768)
      return warn("İstek gövdesi 32 KiB sınırını aşıyor.");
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
    if (op.requestBody) {
      for (const [name, label] of Object.entries(
        op["x-hodeconnect-console"].examples,
      ))
        el("example").add(new Option(label, name));
    }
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
  const access = location.hash.slice(1);
  if (location.hash) window.history.replaceState(null, "", "/");
  const configuration = await fetch("/model.json", {
    credentials: "omit",
    redirect: "error",
  });
  model = await configuration.json();
  if (model.code === "demo_contract_invalid")
    return disconnect(
      "OpenAPI konsol dosyası geçersiz. contracts/openapi.console.overlay.yaml dosyasını kontrol edip sayfayı yenile.",
    );
  if (model.amazon) {
    const { sender, region, daily, scope } = model.amazon;
    document.body.classList.add("amazon-mode");
    el("amazon").hidden = false;
    el("amazon").textContent =
      "Amazon SES · Gerçek test gönderimi · Sandbox · " +
      sender +
      " · " +
      region +
      " · " +
      daily +
      " deneme / 24 saat";
    const identities = node("a", "SES’te adres doğrula ↗");
    identities.href =
      "https://eu-north-1.console.aws.amazon.com/ses/home?region=eu-north-1#/identities";
    identities.target = "_blank";
    identities.rel = "noopener noreferrer";
    el("amazon").append(" · ", identities);
    el("boundScope").textContent = scope;
    document.querySelector(".session strong").textContent =
      "Amazon SES · Staging";
    document.querySelector(".session p").textContent =
      "SES sandbox · Doğrulanmış adresler ve alan adları. 202 sonrası Durumu sorgula ile teslimatı izle.";

    consoleSession = access || prompt("Terminaldeki geçici konsol kodunu gir.");
    if (!/^[a-zA-Z0-9_-]{43}$/.test(consoleSession ?? ""))
      return disconnect("Terminaldeki güncel SES konsolu bağlantısını aç.");
  }
  const common = model.spec["x-hodeconnect-console"];
  el("scriptHelp").replaceChildren(
    ...common.help.map((line) => node("p", line)),
  );
  el("base").textContent = model.api;
  el("version").textContent = "v" + model.spec.info.version;
  buildOperations();
  const response = await request(ops.get("getCapabilities").path);
  if (response.status === 401 && model.amazon)
    return disconnect("Terminaldeki güncel SES konsolu bağlantısını aç.");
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
    [data.organization, data.project, data.application, data.environment].join(
      "/",
    ) !== (model.amazon?.scope ?? "hodetech/sample/backend/development") ||
    data.environment !== (model.amazon ? "staging" : "development")
  )
    throw new Error("Beklenmeyen uygulama kapsamı.");
  applicationContext = {
    organization: data.organization,
    project: data.project,
    application: data.application,
    environment: data.environment,
  };
  connect();
  select("submitMessage");
  newRequest();
  connected = true;
  el("run").disabled = false;
  signalConnection(true);
  el("expiry").textContent = "Oturum sonu · " + time(data.credentialExpiresAt);
  setTimeout(
    disconnect,
    Math.max(0, Date.parse(data.credentialExpiresAt) - Date.now()),
  );
}
function signalConnection(ok) {
  el("connection").textContent = ok ? "Bağlı" : "Çevrimdışı";
  el("connection").className = "connection " + (ok ? "ok" : "bad");
}
function disconnect(message) {
  message ??= model?.amazon
    ? "Oturum sona erdi. pnpm sandbox ile yeniden başlatıp yeni konsol bağlantısını aç."
    : "Oturum sona erdi. pnpm demo:ui ile demoyu yeniden başlat ve sayfayı yenile.";
  disconnectedReason = message;
  connected = false;
  el("run").disabled = true;
  signalConnection(false);
  warn(message);
}
try {
  await start();
} catch {
  disconnect("Konsol bağlantısı yok. Terminali kontrol edip sayfayı yenile.");
}
