const json = (x) => JSON.stringify(x, null, 2);
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// JSON member order and formatting do not create a new trial intent.
// Keep distinct Unicode keys distinct even if a collator considers them equal.
function compareKeys(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
function canonicalTrial(value) {
  if (Array.isArray(value)) return value.map(canonicalTrial);
  if (!record(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort(compareKeys)
      .map((k) => [k, canonicalTrial(value[k])]),
  );
}

function canonical(value) {
  try {
    return Intl.getCanonicalLocales(value)[0];
  } catch {
    return undefined;
  }
}
// Generate synthetic values for existing definitions without retaining an operator's preview data.
function example(spec) {
  if (!record(spec)) return null;
  switch (spec.type) {
    case "object":
      return Object.fromEntries(
        Object.entries(record(spec.properties) ? spec.properties : {}).map(
          ([key, value]) => [key, example(value)],
        ),
      );
    case "array":
      return [example(spec.items)];
    case "string":
      if (spec.enum) return spec.enum[0];
      if (spec.format)
        return spec.format === "date" ? "2026-01-01" : "2026-01-01T00:00:00Z";
      return "Demo"
        .padEnd(Math.min(160, spec.minLength ?? 0), "x")
        .slice(0, spec.maxLength);
    case "boolean":
      return true;
    default:
      return Math.min(
        spec.maximum ?? Infinity,
        Math.max(spec.minimum ?? -Infinity, 1),
      );
  }
}
function viewFrame({ el, t }, mail) {
  const frame = el("iframe");
  frame.setAttribute("sandbox", "");
  frame.referrerPolicy = "no-referrer";
  frame.title = t("Yalıtılmış önizleme", "Isolated preview");
  // Only content returned by the managed renderer. Raw application HTML stays source text.
  frame.srcdoc =
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'\"><style>body{font:16px/1.55 system-ui;color:#152e35;overflow-wrap:anywhere;padding:16px}a{pointer-events:none}</style>" +
    mail.html;
  frame.inert = true;
  return frame;
}
export function studio(ui, user) {
  const {
    t,
    box,
    el,
    select,
    button,
    command,
    confirmChange,
    setDirty,
    leave,
    notice,
  } = ui;
  const input = (value, type = "text") => {
    const x = el("input");
    x.type = type;
    x.value = value;
    return x;
  };
  const text = (v, rows = 4) => {
    const x = el("textarea");
    x.rows = rows;
    x.value = v;
    return x;
  };
  const panel = box("stack hc-studio"),
    tabs = box("tools segment"),
    root = box(
      "stack",
      el("h1", t("E-posta stüdyosu", "Email studio")),
      box(
        "studio-owner",
        el("strong", user.project + " / " + user.app),
        el("small", user.scope, "mono"),
      ),
      tabs,
      panel,
    );
  function markTab(label) {
    for (const tab of tabs.children)
      tab.setAttribute("aria-pressed", String(tab.textContent === label));
  }
  const newTitle = t("Yeni şablon", "New template");
  const field = (s, x) => {
    const l = el("label", s);
    l.append(x);
    return l;
  };
  const read = (op) => command("designRead", { op });
  const title = t("Kendi içeriğimi gönder", "Send my own content");
  const listTitle = t("Şablonlarım", "My templates");
  const parse = (x, quiet = false) => {
    try {
      const value = JSON.parse(x.value);
      if (record(value)) return value;
    } catch {
      // Leave partial JSON intact while the operator is typing.
    }
    if (!quiet) {
      const details = x.closest("details");
      if (details) details.open = true;
      ui.invalidField(
        x,
        t("Geçerli bir JSON nesnesi girin.", "Enter a valid JSON object."),
      );
    }
    return null;
  };
  const designState = (action) =>
    ({
      draft: t("Taslak", "Draft"),
      publish: t("Yayında", "Published"),
      disable: t("Kapalı", "Disabled"),
      archive: t("Arşivlendi", "Archived"),
    })[action];
  const classNames = user.commercial
    ? { marketing: t("Ticari", "Commercial") }
    : {
        notification: t("Bildirim", "Notification"),
        transactional: t("İşlemsel", "Transactional"),
        identity: t("Kimlik doğrulama", "Authentication"),
      };
  async function change(op, info) {
    if (ui.readonly) return;
    const decision = await confirmChange(
      {
        draft: t("Taslağı kaydet", "Save draft"),
        publish: t("Sürümü yayımla", "Publish version"),
        disable: t("Gönderimi kapat", "Disable delivery"),
        archive: t("Şablonu arşivle", "Archive template"),
      }[op.action],
      user.scope +
        " · " +
        info +
        " · " +
        {
          draft: t(
            "Etkin yayın değişmez.",
            "The current publication stays active.",
          ),
          publish: t(
            "Yeni iletiler seçtiğiniz sürümü kullanır.",
            "New messages use the selected version.",
          ),
          disable: t(
            "Bekleyen gönderimler durur. Yeniden yayımlayabilirsiniz.",
            "Pending deliveries stop. You can publish again.",
          ),
          archive: t(
            "Bekleyen gönderimler durur. Bu sözleşme geri açılamaz.",
            "Pending deliveries stop. This contract cannot be reopened.",
          ),
        }[op.action],
    );
    if (!decision) return;
    panel.inert = true;
    try {
      const result = await command("designWrite", { ...decision, op });
      setDirty(false);
      notice(t("Kaydedildi · sürüm ", "Saved · revision ") + result.revision);
      await list();
    } catch (error) {
      if (op.action === "draft" || ![409, 412].includes(error.status))
        throw error;
      await list(undefined, op.key);
      const alert = el(
        "p",
        op.key +
          " · " +
          op.contractVersion +
          " · " +
          t(
            "Sürüm değişti. Güncel kaydı inceleyip işlemi yeniden seçin.",
            "Version changed. Review the current record and choose the action again.",
          ),
        "card attention",
      );
      alert.setAttribute("role", "alert");
      alert.tabIndex = -1;
      panel.prepend(alert);
      panel.inert = false;
      alert.focus();
    } finally {
      panel.inert = false;
    }
  }
  function trial() {
    if (!leave()) return;
    markTab(title);
    setDirty(false);
    const address = input("reader@example.org"),
      subject = input(t("Bağlantı denemesi", "Connection test")),
      plain = text(t("İlk iletiniz hazır.", "Your first message is ready.")),
      html = text(""),
      payload = text("", 10),
      out = box("stack"),
      inbox = box("stack");
    payload.dataset.field = "studio-body";
    out.setAttribute("aria-live", "polite");
    inbox.setAttribute("aria-live", "polite");
    const memory = ui.sessionView;
    let intent = crypto.randomUUID(),
      previousBody,
      editVersion = 0;
    address.dataset.field = "to";
    subject.dataset.field = "subject";
    plain.dataset.field = "text";
    html.dataset.field = "html";
    const source = el("details");
    source.append(
      el(
        "summary",
        t("İstek JSON · gelişmiş alanlar", "Request JSON · advanced fields"),
      ),
      field(t("İstek gövdesi", "Body"), payload),
    );
    function reset() {
      editVersion++;
      out.replaceChildren();
    }
    function sync() {
      reset();
      const previous = parse(payload);
      if (!previous) return;
      payload.value = json({
        ...previous,
        to: [
          { ...previous.to?.[0], address: address.value },
          ...(previous.to ?? []).slice(1),
        ],
        content: {
          ...previous.content,
          subject: subject.value,
          text: plain.value || undefined,
          html: html.value || undefined,
        },
      });
    }
    payload.value = "{}";
    sync();
    const controls = [address, subject, plain, html];
    for (const x of controls)
      x.oninput = () => {
        setDirty(true);
        sync();
      };
    const manual = el(
      "p",
      t(
        "Şablonlu veya özel isteği JSON alanında düzenleyin.",
        "Edit template or custom requests in JSON.",
      ),
    );
    manual.hidden = true;
    payload.oninput = () => updateFields(true);
    function updateFields(changed) {
      if (changed) setDirty(true);
      reset();
      const v = parse(payload, true);
      const editable =
        v &&
        !Object.hasOwn(v, "template") &&
        record(v.content) &&
        Array.isArray(v.to) &&
        record(v.to[0]) &&
        [
          v.to[0].address,
          v.content.subject,
          v.content.text,
          v.content.html,
        ].every((x) => x === undefined || typeof x === "string");
      manual.hidden = !!editable;
      for (const x of controls) x.disabled = !editable;
      address.value = editable ? (v.to[0].address ?? "") : "";
      subject.value = editable ? (v.content.subject ?? "") : "";
      html.value = editable ? (v.content.html ?? "") : "";
      plain.value = editable ? (v.content.text ?? "") : "";
    }
    function appendReceipt(body, answer, expires) {
      const row = el("details", undefined, "card");
      row.dataset.submission = answer.id;
      row.open = true;
      row.append(
        el("summary", body.content?.subject ?? body.template?.key),
        el("small", answer.acceptedAt + " · " + answer.id),
      );
      if (body.content?.text) row.append(el("pre", body.content.text));
      if (body.content?.html) {
        const source = el("details");
        source.append(
          el("summary", t("HTML kaynağı", "HTML source")),
          el("pre", body.content.html),
        );
        row.append(source);
      }
      row.append(
        el(
          "p",
          t(
            "İlk durum kabul anına aittir. BCC adresleri diğer alıcılara gösterilmez.",
            "Initial state at admission. Other recipients do not see BCC addresses.",
          ),
        ),
      );
      for (const { messageId: id, role, index, state } of answer.recipients) {
        const current = el("strong", ui.stateText(state), "pill");
        current.setAttribute("aria-live", "polite");
        const item = box(
          "row",
          el("span", role.toUpperCase() + " · " + body[role][index].address),
          el("code", id),
          current,
        );
        if (user.role === "admin")
          item.append(
            button(t("Durumu yenile", "Refresh status"), async () => {
              const { message } = await command("find", { id });
              if (message?.id === id)
                current.textContent = ui.stateText(message.state);
            }),
          );
        row.append(item);
      }
      for (const old of inbox.children)
        if (old.dataset.submission === answer.id) old.remove();
      inbox.prepend(row);
      const ref = new WeakRef(row);
      setTimeout(
        () => ref.deref()?.remove(),
        Math.max(0, expires - Date.now()),
      );
    }
    // Only this session and scope. No local storage or draft persistence.
    const recent = memory.trial;
    if (recent && recent.expires > Date.now()) {
      intent = recent.intent;
      previousBody = recent.fingerprint;
      payload.value = json(recent.body);
      updateFields(false);
      if (recent.answer)
        appendReceipt(recent.body, recent.answer, recent.expires);
    }
    function rememberTrial(fingerprint, body) {
      const expires = Date.now() + 300000;
      memory.trial = { intent, fingerprint, body, expires };
      setTimeout(() => {
        if (memory.trial?.expires === expires) delete memory.trial;
      }, 300000);
    }
    function recordTrial(body, answer, submitted) {
      if (editVersion === submitted) setDirty(false);
      const pending = memory.trial;
      if (pending?.intent === intent) {
        pending.answer = answer;
        appendReceipt(body, answer, pending.expires);
      }
    }
    async function test(send) {
      const body = parse(payload);
      if (!body) return;
      const fingerprint = JSON.stringify(canonicalTrial(body));
      const submitted = editVersion;
      const confirm = send
        ? await confirmChange(
            t("Sentetik gönderim", "Synthetic send"),
            t(
              "Bu deneme kullanım ve kota sayaçlarına dahil edilir.",
              "This trial counts toward usage and quotas.",
            ),
          )
        : null;
      if (editVersion !== submitted || (send && !confirm)) return;
      if (send && previousBody !== fingerprint) {
        intent = crypto.randomUUID();
        previousBody = fingerprint;
      }
      if (send) rememberTrial(fingerprint, body);
      const answer = send
        ? await command("trialSend", { ...confirm, body, intent })
        : await command("trial", { body });
      if (editVersion === submitted)
        out.replaceChildren(
          el(
            "h2",
            send
              ? t("Kabul makbuzu", "Receipt")
              : t("Doğrulama geçti", "Validation passed"),
          ),
          el("pre", json(answer)),
        );
      if (send) recordTrial(body, answer, submitted);
    }
    panel.replaceChildren(
      box(
        "card stack",
        el("h2", title),
        el(
          "p",
          t(
            "Yerel test · Yalnız örnek veriler kullanın. İletiler dışarı çıkmaz. Denemeler kullanım, kota ve tahmini maliyete dahil edilir. Aynı isteği tekrar göndermek aynı anahtarı kullanır.",
            "Local test · Synthetic data only. No external delivery. Trials count toward usage, quotas and cost estimates. Repeating the same request keeps the original key.",
          ),
        ),
        box(
          "hc-fields",
          field(t("Alıcı", "Recipient"), address),
          field(t("Konu", "Subject"), subject),
        ),
        field(t("Düz metin", "Plain text"), plain),
        field("HTML", html),
        manual,
        source,
        box(
          "tools",
          button(t("Göndermeden doğrula", "Validate without sending"), () =>
            test(false),
          ),
          ...(!ui.readonly
            ? [
                button(
                  t("Kutuda dene", "Test in mailbox"),
                  () => test(true),
                  "primary",
                ),
              ]
            : []),
        ),
        out,
      ),
      el(
        "h2",
        t("Sentetik posta kutusu · 5 dakika", "Synthetic mailbox · 5 minutes"),
      ),
      inbox,
    );
  }
  function appendTemplate(group, x) {
    const id = { key: x.key, contractVersion: x.contractVersion };
    const label = x.key + " · " + x.contractVersion + " / " + x.contentVersion;
    const choices = box("tools");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", label);
    const history = box("stack");
    const load = async (n) =>
      edit(
        (await read({ action: "version", ...id, contentVersion: n }))
          .definition,
        x.revision,
      );
    const decision = (action, n) =>
      change(
        {
          action,
          ...id,
          revision: x.revision,
          ...(n && { contentVersion: n }),
        },
        x.key +
          " · " +
          t("Sözleşme ", "Contract ") +
          x.contractVersion +
          " · " +
          t("Sürüm ", "Version ") +
          (n ?? x.publishedVersion ?? x.contentVersion),
      );
    if (x.action !== "archive") {
      choices.append(
        button(t("Düzenle", "Edit"), () => load(x.contentVersion)),
      );
      if (!ui.readonly) {
        choices.append(
          button(t("Kopyadan oluştur", "Duplicate"), async () => {
            const { definition } = await read({
              action: "version",
              ...id,
              contentVersion: x.contentVersion,
            });
            edit(
              {
                ...definition,
                key: "",
                contractVersion: 1,
                name: (definition.name + t(" kopyası", " copy")).slice(0, 80),
              },
              0,
              true,
            );
          }),
        );
        if (x.action !== "publish")
          choices.append(
            button(
              t("Yayımla", "Publish"),
              () => decision("publish", x.contentVersion),
              "primary",
            ),
          );
        if (x.publishedVersion != null)
          choices.append(
            button(t("Kapat", "Disable"), () =>
              decision("disable", x.publishedVersion),
            ),
          );
        choices.append(
          button(
            t("Arşivle", "Archive"),
            () => decision("archive", x.publishedVersion ?? x.contentVersion),
            "danger",
          ),
        );
      }
    }
    let moreHistory;
    async function past(before) {
      const page = await read({ action: "history", ...id, before });
      const first = before ? history.querySelectorAll(".row").length : 0;
      moreHistory?.remove();
      if (!before) history.replaceChildren();
      for (const h of page.history) {
        const row = box(
          "row",
          el(
            "span",
            h.revision +
              " · " +
              designState(h.action) +
              " · " +
              h.recorded +
              " · " +
              h.actor,
          ),
        );
        if (h.action === "draft" && x.action !== "archive") {
          row.append(
            button(t("Aç", "Open") + " v" + h.content, () => load(h.content)),
          );
          if (!ui.readonly)
            row.append(
              button(t("Bu sürümü yayımla", "Publish version"), () =>
                decision("publish", h.content),
              ),
            );
        }
        history.append(row);
      }
      const added = history.querySelectorAll(".row")[first];
      if (added) {
        added.tabIndex = -1;
        added.focus();
      }
      if (page.more) {
        moreHistory = button(t("Önceki kayıtlar", "Earlier entries"), () =>
          past(page.history.at(-1).revision),
        );
        history.append(moreHistory);
      }
    }
    choices.append(button(t("Geçmiş", "History"), () => past()));
    group.append(
      box(
        "card stack template-entry",
        box(
          "row",
          el("h2", x.name),
          el("strong", designState(x.action), "tag"),
        ),
        box(
          "template-meta",
          el("code", x.key),
          el("span", classNames[x.class] ?? x.class),
          el("span", t("Sözleşme v", "Contract v") + x.contractVersion),
          el("span", t("İçerik v", "Content v") + x.contentVersion),
          el("span", x.locales.join(" · ")),
        ),
        el(
          "p",
          x.publishedVersion != null
            ? t("Etkin sürüm · ", "Live version · ") + x.publishedVersion
            : t("Etkin yayın yok", "No live version"),
        ),
        choices,
        history,
      ),
    );
  }

  async function list(after, q, prior = []) {
    if (!leave()) return;
    panel.inert = true;
    let data;
    try {
      data = await read({ action: "list", after, q });
    } finally {
      panel.inert = false;
    }
    setDirty(false);
    markTab(listTitle);
    const search = input(q ?? "", "search");
    search.dataset.field = "studio-search";
    const filter = () => {
      const prefix = search.value.trim();
      if (prefix && !/^[a-z][a-z0-9_-]{0,63}$/.test(prefix))
        return ui.invalidField(
          search,
          t(
            "Küçük harfle başlayın. a–z, 0–9, - ve _ kullanın.",
            "Start with a letter. Use a–z, 0–9, - and _.",
          ),
        );
      return list(undefined, prefix || undefined);
    };
    const submit = button(t("Ara", "Search"), filter);
    search.onkeydown = (e) => {
      if (e.key === "Enter") submit.click();
    };
    const group = box("stack");
    if (after || q || data.more) {
      const globalSearch = el("details");
      globalSearch.open = !!q || !!after;
      globalSearch.append(
        el(
          "summary",
          t("Tüm sayfalarda anahtarla ara", "Search all pages by key"),
        ),
        box(
          "hc-fields",
          field(t("Anahtar başlangıcı", "Key prefix"), search),
          submit,
          ...(after || q
            ? [button(t("Tüm şablonlar", "All templates"), () => list())]
            : []),
        ),
      );
      group.append(globalSearch);
    }
    if (data.templates.length) {
      const local = input("", "search");
      local.placeholder = t(
        "Bu sayfada ad, dil veya anahtar ara",
        "Find name, language or key on this page",
      );
      local.setAttribute("aria-label", local.placeholder);
      const state = select(
        [
          ["", t("Tüm durumlar", "All states")],
          ["live", t("Etkin yayını var", "With live publication")],
          ["draft", t("Taslağı var", "Draft")],
          ["disable", designState("disable")],
          ["archive", designState("archive")],
        ],
        t("Sayfadaki durum", "State on page"),
      );
      const count = el("small");
      count.setAttribute("role", "status");
      group.append(box("fleet-tools", local, state, count));
      const cards = data.templates.map((x) => {
        appendTemplate(group, x);
        return { x, node: group.lastElementChild };
      });
      const normalize = (s) =>
        s.trim().toLowerCase().replaceAll("ı", "i").replaceAll("̇", "");
      const narrow = () => {
        let n = 0;
        for (const { x, node } of cards) {
          const haystack = [x.name, x.key, ...x.locales].map(normalize);
          const ok =
            state.value === "live"
              ? x.publishedVersion != null
              : !state.value || x.action === state.value;
          node.hidden = !(
            ok && haystack.some((s) => s.includes(normalize(local.value)))
          );
          if (!node.hidden) n++;
        }
        count.textContent = n
          ? n + " / " + cards.length
          : t("Eşleşme yok", "No matches");
      };
      local.oninput = state.onchange = narrow;
      narrow();
    }
    if (!data.templates.length) {
      group.append(
        el(
          "p",
          t(
            "Şablon yok. Doğrudan gönderim için şablon gerekmez.",
            "No templates. Direct delivery works without one.",
          ),
          "card",
        ),
      );
      if (!ui.readonly && !q)
        group.append(
          button(
            t("İlk şablonumu oluştur", "Create my first template"),
            createTemplate,
            "primary",
          ),
        );
    }
    group.append(el("small", t("Sayfa ", "Page ") + (prior.length + 1)));
    if (prior.length)
      group.append(
        button(t("Önceki sayfa", "Previous page"), () =>
          list(prior.at(-1), q, prior.slice(0, -1)),
        ),
      );
    if (data.more)
      group.append(
        button(t("Sonraki sayfa", "Next page"), () =>
          list(data.nextCursor, q, [...prior, after]),
        ),
      );
    panel.replaceChildren(group);
    if (after || q || document.activeElement === document.body)
      (group.querySelector(".fleet-tools input") ?? search).focus({
        preventScroll: true,
      });
  }
  function edit(d, revision = 0, duplicate = false) {
    if (!leave()) return;
    markTab(revision ? listTitle : newTitle);
    setDirty(false);
    const key = input(d.key),
      name = input(d.name),
      version = input(d.contractVersion, "number"),
      lang = select([], t("Çeviri", "Translation")),
      language = input(""),
      direction = select(
        [
          ["auto", t("Otomatik", "Automatic")],
          ["ltr", t("Soldan sağa", "Left to right")],
          ["rtl", t("Sağdan sola", "Right to left")],
        ],
        t("Yazı yönü", "Text direction"),
      ),
      cls = select(Object.entries(classNames), t("Sınıf", "Class"));
    if (d.class && !Object.hasOwn(classNames, d.class)) {
      const legacy = el(
        "option",
        d.class +
          t(" · bu kapsamda kullanılamaz", " · unavailable in this scope"),
      );
      legacy.value = d.class;
      legacy.disabled = true;
      cls.append(legacy);
    }
    cls.value = d.class;
    const original = d.translations[d.defaultLocale];
    const subject = input(original.subject),
      plain = text(original.text ?? ""),
      html = text(original.html ?? ""),
      source = text(json(d), 14),
      sample = text(
        json(
          revision || duplicate
            ? example(d.variables)
            : { title: t("Yeni rapor", "New report") },
        ),
      ),
      out = box("stack");
    source.dataset.field = "studio-definition";
    sample.dataset.field = "studio-sample";
    lang.dataset.field = "studio-locale";
    language.dataset.field = "studio-language";
    language.placeholder = "de, fr-CA, ar, zh-Hant";
    version.min = "1";
    key.placeholder = t("Örn. siparis_onayi", "e.g. order_receipt");
    key.maxLength = 64;
    plain.rows = 6;
    html.rows = 6;
    const dirtyFlag = el(
      "span",
      revision
        ? t("Kayıtlı sürüm", "Saved version")
        : t("Yeni taslak", "New draft"),
      "tag",
    );
    const edited = () => {
      dirtyFlag.textContent = t("Kaydedilmedi", "Unsaved");
      setDirty(true);
    };
    function editorHint() {
      if (duplicate)
        return t(
          "Yeni bir anahtar girin. Kaynak şablon değişmeyecek.",
          "Enter a new key. The original template stays unchanged.",
        );
      return revision
        ? t(
            "Değişiklikleri yeni bir içerik sürümü olarak kaydedin. Yayın ayrıca yapılır.",
            "Save changes as a content version. Publishing is separate.",
          )
        : t(
            "Örnek içeriği düzenleyin. Ürün, istekte anahtarı ve sözleşme sürümünü kullanır.",
            "Edit the example. The application requests the key and contract version.",
          );
    }
    const subtitle = editorHint();

    key.readOnly = version.readOnly = !!revision;
    cls.disabled = !!revision;
    for (const [field, node] of Object.entries({
      name,
      key,
      contractVersion: version,
      subject,
      text: plain,
      html,
    }))
      node.dataset.field = field;
    out.setAttribute("aria-live", "polite");
    const advanced = el("details");
    const fields = box(
      "hc-fields",
      field(t("Ad", "Name"), name),
      field(t("Anahtar", "Key"), key),
      field(t("Sözleşme sürümü", "Contract version"), version),
      field(t("Sınıf", "Class"), cls),
    );
    const form = box(
      "card stack template-builder",
      el(
        "h2",
        revision
          ? t("İçeriği düzenle", "Edit content")
          : t("Yeni şablon", "New template"),
      ),
      box(
        "overview-head",
        el("h3", t("1 · Kimlik ve sözleşme", "1 · Identity and contract")),
        dirtyFlag,
      ),
      el("p", subtitle, "caption"),
      fields,
      el("h3", t("2 · Dil ve içerik", "2 · Language and content")),
      box(
        "hc-fields",
        field(t("Çeviri", "Translation"), lang),
        field(t("Yazı yönü", "Text direction"), direction),
        button(t("Varsayılan yap", "Set default"), makeDefault),
      ),
      box(
        "hc-fields",
        field(
          t(
            "Yeni dil · seçili çeviriyi kopyalar",
            "New locale · copies selected translation",
          ),
          language,
        ),
        button(t("Çeviri ekle", "Add translation"), addTranslation),
      ),
      field(t("Konu", "Subject"), subject),
      field(t("Düz metin", "Plain text"), plain),
      field("HTML", html),
    );
    let current = d.defaultLocale;
    const invalidSource = el(
      "p",
      t(
        "Görsel düzenleyici için JSON tanımını ve varsayılan çeviriyi tamamlayın.",
        "Complete the JSON definition and default translation to enable visual editing.",
      ),
    );
    invalidSource.setAttribute("role", "status");
    const variable = input("");
    variable.dataset.field = "studio-variable";
    const kind = select(
      [
        ["string", t("Metin", "String")],
        ["boolean", t("Mantıksal", "Boolean")],
        ["number", t("Sayı", "Number")],
        ["integer", t("Tamsayı", "Integer")],
      ],
      t("Tür", "Type"),
    );
    const tokens = box("tools");
    const examples = el("div", undefined, "example-fields hc-fields");
    form.append(
      el("h3", t("3 · Parametreler", "3 · Variables")),
      box(
        "hc-fields",
        field(t("Yeni zorunlu parametre", "New required variable"), variable),
        field(t("Tür", "Type"), kind),
        button(t("Parametre ekle", "Add variable"), addVariable),
      ),
      el(
        "p",
        t(
          "Parametreyi eklemek için önce konuya veya gövdeye, ardından adına tıklayın.",
          "Select a subject or body field, then choose a variable to insert it.",
        ),
      ),
      tokens,
      invalidSource,
    );
    const controls = form.querySelectorAll("input, textarea, button, select");
    let target = plain;
    for (const n of [plain, subject, html])
      n.onfocus = () => {
        target = n;
      };
    function populate(value) {
      const translations = value?.translations;
      const valid =
        record(translations) &&
        Object.hasOwn(translations, value.defaultLocale) &&
        Object.values(translations).every(record) &&
        record(value.variables?.properties);
      invalidSource.hidden = !!valid;
      for (const n of controls)
        n.disabled = !valid || (!!revision && [key, version, cls].includes(n));
      tokens.replaceChildren();
      if (!valid) return;
      if (!Object.hasOwn(translations, current)) current = value.defaultLocale;
      key.value = value.key ?? "";
      name.value = value.name ?? "";
      cls.value = value.class ?? "";
      version.value = value.contractVersion ?? "";
      lang.replaceChildren();
      for (const code of Object.keys(translations))
        lang.add(
          new Option(
            code +
              (code === value.defaultLocale
                ? t(" · varsayılan", " · default")
                : ""),
            code,
          ),
        );
      lang.value = current;
      const tr = translations[current];
      subject.value = tr.subject ?? "";
      plain.value = tr.text ?? "";
      html.value = tr.html ?? "";
      direction.value = tr.direction ?? "auto";
      subject.dir = plain.dir = direction.value || "auto";
      for (const [key, spec] of Object.entries(value.variables.properties)) {
        if (!["string", "boolean", "number", "integer"].includes(spec?.type))
          continue;
        const token = "{{" + key + "}}";
        tokens.append(
          button(token, () => {
            if (target === subject && spec.sensitive)
              return notice(
                t(
                  "Hassas alan konuya eklenemez.",
                  "Sensitive fields cannot be used in a subject.",
                ),
                true,
              );
            target.setRangeText(
              token,
              target.selectionStart,
              target.selectionEnd,
              "end",
            );
            target.dispatchEvent(new Event("input", { bubbles: true }));
            target.focus();
          }),
        );
      }
    }
    function store(value) {
      source.value = json(value);
      populate(value);
      edited();
      sampleFields();
      out.replaceChildren();
    }
    function addVariable() {
      const value = parse(source),
        vars = parse(sample);
      if (!value || !vars) return;
      const field = variable.value.trim();
      if (
        !/^[A-Za-z]\w{0,63}$/.test(field) ||
        Object.hasOwn(Object.prototype, field) ||
        Object.hasOwn(value.variables.properties, field)
      )
        return ui.invalidField(
          variable,
          t(
            "Benzersiz bir ad seçin. Harfle başlayın, harf, rakam ve _ kullanın.",
            "Choose a unique name starting with a letter. Use letters, digits and _.",
          ),
        );
      if (
        value.variables.required !== undefined &&
        !Array.isArray(value.variables.required)
      ) {
        advanced.open = true;
        return ui.invalidField(
          source,
          t("required bir liste olmalı.", "required must be an array."),
        );
      }
      value.variables.properties[field] = { type: kind.value };
      value.variables.required ??= [];
      value.variables.required.push(field);
      if (!Object.hasOwn(vars, field)) {
        const scalar = kind.value === "boolean" ? true : 1;
        vars[field] = kind.value === "string" ? t("Örnek", "Sample") : scalar;
      }
      sample.value = json(vars);
      variable.value = "";
      store(value);
    }
    function makeDefault() {
      const value = parse(source);
      if (!value || value.defaultLocale === current) return;
      value.defaultLocale = current;
      store(value);
    }
    function addTranslation() {
      const value = parse(source);
      if (!value) return;
      const code = canonical(language.value.trim());
      if (
        !code ||
        [
          ...Object.keys(value.translations),
          ...Object.keys(value.fallbacks ?? {}),
        ].some((x) => canonical(x) === code)
      )
        return ui.invalidField(
          language,
          t(
            "Çeviri veya eşleme için kullanılmayan geçerli bir dil etiketi girin.",
            "Enter a valid language tag not used in translations or fallbacks.",
          ),
        );
      value.translations[code] = value.translations[current];
      current = code;
      language.value = "";
      store(value);
      subject.focus();
    }
    function update(e) {
      const value = parse(source);
      if (!value) return;
      const tr = value.translations[current];
      if (e.target === name) value.name = name.value;
      if (e.target === key) value.key = key.value;
      if (e.target === cls) value.class = cls.value;
      if (e.target === version) value.contractVersion = Number(version.value);
      if (e.target === subject) tr.subject = subject.value;
      if (e.target === plain) tr.text = plain.value || undefined;
      if (e.target === html) tr.html = html.value || undefined;
      if (e.target === direction)
        tr.direction = subject.dir = plain.dir = direction.value;
      source.value = json(value);
    }
    for (const n of [name, key, version, direction, cls, subject, plain, html])
      n.oninput = update;
    lang.onchange = () => {
      current = lang.value;
      populate(parse(source));
      out.replaceChildren();
    };
    function sampleFields() {
      examples.replaceChildren();
      const def = parse(source, true),
        vars = parse(sample, true);
      if (!record(def?.variables?.properties) || !vars) return;
      for (const [name, spec] of Object.entries(def.variables.properties)) {
        if (!["string", "number", "integer", "boolean"].includes(spec?.type))
          continue;
        const inputType = spec.type === "string" ? "text" : "number";
        const node =
          spec.type === "boolean"
            ? select(
                [
                  ["true", t("Evet", "Yes")],
                  ["false", t("Hayır", "No")],
                ],
                name,
              )
            : input(vars[name] ?? "", inputType);
        if (spec.type === "boolean") node.value = String(vars[name]);
        node.oninput = () => {
          const next = parse(sample, true);
          if (!next) return;
          if (spec.type === "boolean") next[name] = node.value === "true";
          else if (spec.type === "string") next[name] = node.value;
          else if (node.value === "") delete next[name];
          else next[name] = node.valueAsNumber;
          sample.value = json(next);
        };
        examples.append(field(name + " · " + spec.type, node));
      }
    }
    source.oninput = () => {
      populate(parse(source, true));
      sampleFields();
    };
    sample.oninput = sampleFields;
    sampleFields();

    form.oninput = (e) => {
      if ([lang, language, variable, kind].includes(e.target)) return;
      edited();
      out.replaceChildren();
    };
    populate(d);
    advanced.append(
      el(
        "summary",
        t(
          "Parametre, çeviri, marka ve bileşenler",
          "Variables, translations, brand and blocks",
        ),
      ),
      el(
        "p",
        t(
          "Yeni bir alan için variables.properties içine tipini, translations içine {{alan}} bağını ekleyin. Sınıf veya veri tipi değişirse sözleşme sürümünü artırın.",
          "Add the type under variables.properties and use {{field}} in translations. Increase the contract version for a changed class or schema.",
        ),
      ),
      field(t("Tam tanım · JSON", "Full definition · JSON"), source),
    );
    const preview = async () => {
      const definition = parse(source),
        variables = parse(sample);
      if (!definition || !variables) return;
      const snapshot = [current, source.value, sample.value];
      const mail = await read({
        action: "preview",
        definition,
        variables,
        locale: current,
        exactLocale: true,
      });
      if (
        current !== snapshot[0] ||
        source.value !== snapshot[1] ||
        sample.value !== snapshot[2]
      )
        return;
      const heading = el("h2", mail.subject),
        body = el("pre", mail.text ?? "");
      heading.lang = body.lang = mail.locale;
      heading.dir = body.dir = direction.value || "auto";
      out.replaceChildren(
        el("p", t("Önizleme · ", "Preview · ") + mail.locale),
        heading,
        body,
      );
      if (mail.html) {
        const code = el("details");
        code.append(
          el("summary", t("HTML kaynağı", "HTML source")),
          el("pre", mail.html),
        );
        out.append(viewFrame(ui, mail), code);
      }
    };
    function copyDraft() {
      advanced.open = true;
      source.focus();
      source.select();
      notice(
        t(
          "Taslak seçildi. Kopyalamak için ⌘C veya Ctrl+C kullanın.",
          "Draft selected. Press ⌘C or Ctrl+C to copy.",
        ),
      );
    }
    const save = async () => {
      const definition = parse(source);
      if (!definition) return;
      if (
        !["marketing", "identity", "notification", "transactional"].includes(
          definition.class,
        )
      ) {
        advanced.open = true;
        return ui.invalidField(
          source,
          t(
            "Geçerli bir şablon sınıfı seçin.",
            "Choose a valid template class.",
          ),
        );
      }
      if (Boolean(user.commercial) !== (definition.class === "marketing")) {
        if (cls.disabled) advanced.open = true;
        return ui.invalidField(
          cls.disabled ? source : cls,
          t(
            "Şablon sınıfı uygulamanın ticari gönderim ayarıyla eşleşmiyor.",
            "The template class must match this application's commercial sending setting.",
          ),
        );
      }
      if (
        revision &&
        (definition.key !== d.key ||
          definition.class !== d.class ||
          definition.contractVersion !== d.contractVersion)
      )
        return ui.invalidField(
          source,
          t(
            "Anahtar, sınıf ve sözleşme sabittir. Yeni şablon açın.",
            "Key, class and contract are fixed. Create a new template.",
          ),
        );
      try {
        return await change(
          {
            action: "draft",
            definition,
            revision,
          },
          definition.key + " · " + definition.contractVersion,
        );
      } catch (e) {
        if (![409, 412].includes(e.status)) throw e;
        const alert = box(
          "card stack",
          el(
            "strong",
            t(
              "Kayıt değişti. Taslağınız korunuyor.",
              "Revision changed. Your draft is preserved.",
            ),
          ),
          button(t("Son sürümle karşılaştır", "Compare latest"), async () => {
            const id = {
              key: definition.key,
              contractVersion: definition.contractVersion,
            };
            const { history } = await read({ action: "history", ...id });
            if (!history.length) return;
            const current = await read({
              action: "version",
              ...id,
              contentVersion: history[0].content,
            });
            out.replaceChildren(
              alert,
              el(
                "h3",
                t("Kayıtlı sürüm", "Saved version") +
                  " · " +
                  history[0].revision,
              ),
              el("pre", json(current.definition)),
              button(t("Taslağımla devam et", "Keep my draft"), () => {
                revision = history[0].revision;
                out.replaceChildren();
                setDirty(true);
                copyDraft();
              }),
            );
          }),
          button(t("Listeyi yenile", "Reload list"), () => list()),
        );
        alert.setAttribute("role", "alert");
        alert.tabIndex = -1;
        out.replaceChildren(alert);
        alert.focus();
      }
    };
    const sampleSource = el("details");
    sampleSource.append(
      el("summary", t("Örnek veriyi JSON olarak düzenle", "Edit sample JSON")),
      field(t("Örnek değerler · JSON", "Sample values · JSON"), sample),
    );
    const inspector = box(
      "card stack preview-panel",
      el("h3", t("4 · Önizleme", "4 · Preview")),
    );
    const actions = box("tools editor-commands");
    inspector.oninput = () => out.replaceChildren();
    form.append(advanced);
    inspector.append(
      el(
        "p",
        t(
          "Yalnız sentetik değerler kullanın. Önizleme verileri kaydedilmez. Alıcıları ve ekleri gönderimden önce doğrulayın.",
          "Use synthetic values only. Preview values are not saved. Validate recipients and files before sending.",
        ),
      ),
      examples,
      sampleSource,
      actions,
      out,
    );
    actions.append(
      button(t("Önizle", "Preview"), preview),
      button(t("Taslağı kopyala", "Copy draft"), copyDraft),
      ...(!ui.readonly
        ? [button(t("Taslağı kaydet", "Save draft"), save, "primary")]
        : []),
    );
    panel.replaceChildren(box("template-layout", form, inspector));
    if (duplicate) edited();
    (duplicate ? key : name).focus();
  }
  function createTemplate() {
    edit({
      key: "notice",
      name: t("Bildirim", "Notice"),
      class: user.commercial ? "marketing" : "notification",
      contractVersion: 1,
      defaultLocale: t("tr", "en"),
      variables: {
        type: "object",
        properties: { title: { type: "string" } },
        required: ["title"],
        additionalProperties: false,
      },
      translations: {
        [t("tr", "en")]: {
          subject: "{{title}}",
          text: t("Merhaba, {{title}}", "Hello, {{title}}"),
        },
      },
    });
  }
  if (user.testing) tabs.append(button(title, trial));
  if (user.designs) {
    tabs.append(button(listTitle, () => list()));
    if (!ui.readonly) tabs.append(button(newTitle, createTemplate));
  }
  if (user.testing) {
    trial();
    return root;
  }
  return list().then(() => root);
}
