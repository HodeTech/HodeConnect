const json = (x) => JSON.stringify(x, null, 2);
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
    tabs = box("tools"),
    root = box(
      "stack",
      el("h1", t("E-posta stüdyosu", "Email studio")),
      el("p", user.scope, "mono"),
      tabs,
      panel,
    );
  const field = (s, x) => {
    const l = el("label", s);
    l.append(x);
    return l;
  };
  const read = (op) => command("designRead", { op });
  const title = t("Kendi içeriğimi gönder", "Send my own content");
  const listTitle = t("Şablonlarım", "My templates");
  const parse = (x) => {
    try {
      return JSON.parse(x.value);
    } catch {
      ui.invalidField(
        x,
        t("JSON biçimini kontrol edin.", "Check JSON format."),
      );
      return null;
    }
  };
  async function change(op, info) {
    if (ui.readonly) return;
    const decision = await confirmChange(
      t("Şablon kararı", "Template decision"),
      info,
    );
    if (!decision) return;
    const result = await command("designWrite", { ...decision, op });
    setDirty(false);
    notice(t("Kaydedildi · sürüm ", "Saved · revision ") + result.revision);
    await list();
  }
  function trial() {
    if (!leave()) return;
    setDirty(false);
    const address = input("reader@example.org"),
      subject = input(t("Bağlantı denemesi", "Connection test")),
      plain = text(t("İlk iletiniz hazır.", "Your first message is ready.")),
      html = text(""),
      payload = text("", 10),
      out = box("stack"),
      inbox = box("stack");
    let intent = crypto.randomUUID();
    const source = el("details");
    source.append(
      el(
        "summary",
        t("İstek JSON · gelişmiş alanlar", "Request JSON · advanced fields"),
      ),
      field(t("İstek gövdesi", "Body"), payload),
    );
    function reset() {
      out.replaceChildren();
      intent = crypto.randomUUID();
    }
    function sync() {
      reset();
      const previous = parse(payload) ?? {};
      payload.value = json({
        ...previous,
        to: [
          { ...previous.to?.[0], address: address.value },
          ...(previous.to ?? []).slice(1),
        ],
        content: {
          ...previous.content,
          subject: subject.value,
          ...{ text: plain.value || undefined, html: html.value || undefined },
        },
      });
    }
    payload.value = "{}";
    sync();
    for (const x of [address, subject, plain, html]) x.oninput = sync;
    payload.oninput = () => {
      reset();
      try {
        const v = JSON.parse(payload.value);
        address.value = v.to?.[0]?.address ?? "";
        subject.value = v.content?.subject ?? "";
        html.value = v.content?.html ?? "";
        plain.value = v.content?.text ?? "";
      } catch {}
    };
    async function test(send) {
      const body = parse(payload);
      if (!body) return;
      const confirm = send
        ? await confirmChange(
            t("Sentetik gönderim", "Synthetic send"),
            t(
              "Yalnız bu geliştirme kutusunda dene.",
              "Test only in this development mailbox.",
            ),
          )
        : null;
      if (send && !confirm) return;
      const answer = send
        ? await command("trialSend", { ...confirm, body, intent })
        : await command("trial", { body });
      out.replaceChildren(
        el(
          "h2",
          send
            ? t("Kabul makbuzu", "Receipt")
            : t("Doğrulama geçti", "Validation passed"),
        ),
        el("pre", json(answer)),
      );
      if (send) {
        const row = el("details", undefined, "card");
        row.append(
          el("summary", body.content?.subject ?? body.template?.key),
          el("p", answer.acceptedAt),
          el("pre", json(body)),
          el("pre", json(answer.recipients)),
        );
        inbox.prepend(row);
        setTimeout(() => row.remove(), 300000);
      }
    }
    panel.replaceChildren(
      box(
        "card stack",
        el("h2", title),
        el(
          "p",
          t(
            "Yerel test · Yalnız örnek veriler kullanın. İletiler dışarı çıkmaz. Aynı isteği tekrar göndermek aynı anahtarı kullanır.",
            "Local test · Synthetic data only. No external delivery. Repeating the same request keeps the original key.",
          ),
        ),
        box(
          "hc-fields",
          field(t("Alıcı", "Recipient"), address),
          field(t("Konu", "Subject"), subject),
        ),
        field(t("Düz metin", "Plain text"), plain),
        field("HTML", html),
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
        t("Sentetik istekler · 5 dakika", "Synthetic requests · 5 minutes"),
      ),
      inbox,
    );
  }
  async function list(after) {
    if (!leave()) return;
    const data = await read({ action: "list", after });
    setDirty(false);
    const group = box("stack");
    for (const x of data.templates) {
      const id = { key: x.key, contractVersion: x.contractVersion };
      const label =
        x.key + " · " + x.contractVersion + " / " + x.contentVersion;
      const choices = box("tools");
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
          label + " · " + action + " · " + (n ?? ""),
        );
      if (x.action !== "archive") {
        choices.append(
          button(t("Düzenle", "Edit"), () => load(x.contentVersion)),
        );
        if (!ui.readonly) {
          if (x.action !== "publish")
            choices.append(
              button(
                t("Yayımla", "Publish"),
                () => decision("publish", x.contentVersion),
                "primary",
              ),
            );
          if (x.action !== "disable")
            choices.append(
              button(t("Kapat", "Disable"), () => decision("disable")),
            );
          choices.append(
            button(
              t("Arşivle", "Archive"),
              () => decision("archive"),
              "danger",
            ),
          );
        }
      }
      async function past(before) {
        const page = await read({ action: "history", ...id, before });
        if (!before) history.replaceChildren();
        for (const h of page.history) {
          const row = box(
            "row",
            el("span", h.revision + " · " + h.action + " · " + h.recorded),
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
        if (page.history.length === 50)
          history.append(
            button(t("Önceki kayıtlar", "Earlier entries"), () =>
              past(page.history.at(-1).revision),
            ),
          );
      }
      choices.append(button(t("Geçmiş", "History"), () => past()));
      group.append(
        box(
          "card stack",
          box("row", el("h2", x.name), el("strong", x.action, "tag")),
          el(
            "p",
            label + " · " + x.locales.join(", ") + " · " + x.class,
            "mono",
          ),
          choices,
          history,
        ),
      );
    }
    if (!data.templates.length)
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
    if (data.more)
      group.append(
        button(t("Sonraki sayfa", "Next page"), () => list(data.nextCursor)),
      );
    panel.replaceChildren(group);
  }
  function edit(d, revision = 0) {
    if (!leave()) return;
    setDirty(false);
    const key = input(d.key),
      name = input(d.name),
      version = input(d.contractVersion, "number"),
      lang = input(d.defaultLocale),
      cls = select(
        ["notification", "identity", "transactional"].map((x) => [x, x]),
        t("Sınıf", "Class"),
      );
    cls.value = d.class;
    const original = d.translations[d.defaultLocale];
    const subject = input(original.subject),
      plain = text(original.text ?? ""),
      html = text(original.html ?? ""),
      source = text(json(d), 14),
      sample = text(
        json(revision ? {} : { title: t("Yeni rapor", "New report") }),
      ),
      out = box("stack");
    const advanced = el("details");
    const fields = box(
      "hc-fields",
      field(t("Ad", "Name"), name),
      field(t("Anahtar", "Key"), key),
      field(t("Sözleşme sürümü", "Contract version"), version),
      field(t("Varsayılan dil", "Default locale"), lang),
      field(t("Sınıf", "Class"), cls),
    );
    const form = box(
      "card stack",
      el(
        "h2",
        revision
          ? t("İçeriği düzenle", "Edit content")
          : t("Yeni şablon", "New template"),
      ),
      fields,
      field(t("Konu", "Subject"), subject),
      field(t("Düz metin", "Plain text"), plain),
      field("HTML", html),
    );
    let current = d.defaultLocale;
    function update() {
      const value = parse(source);
      if (!value) return;
      value.name = name.value;
      value.key = key.value;
      value.class = cls.value;
      value.contractVersion = Number(version.value);
      if (!value.translations || typeof value.translations !== "object") return;
      const tr = {
        ...value.translations[current],
        subject: subject.value,
        text: plain.value || undefined,
        html: html.value || undefined,
      };
      value.defaultLocale = lang.value;
      if (
        current !== lang.value &&
        Object.hasOwn(value.translations, lang.value)
      )
        return notice(
          t(
            "Bu dil zaten tanımlı. JSON üzerinden seçin.",
            "Locale exists. Select it in JSON.",
          ),
          true,
        );
      delete value.translations[current];
      current = lang.value;
      value.translations = { ...value.translations, [current]: tr };
      source.value = json(value);
    }
    for (const n of [name, key, version, lang, cls, subject, plain, html])
      n.oninput = update;
    source.oninput = () => {
      try {
        const x = JSON.parse(source.value),
          y = x.translations[x.defaultLocale];
        if (!y) return;
        current = x.defaultLocale;
        key.value = x.key;
        name.value = x.name;
        cls.value = x.class;
        version.value = x.contractVersion;
        lang.value = current;
        subject.value = y.subject;
        plain.value = y.text ?? "";
        html.value = y.html ?? "";
      } catch {}
    };
    form.oninput = () => {
      setDirty(true);
      out.replaceChildren();
    };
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
      const mail = await read({
        action: "preview",
        definition,
        variables,
        locale: definition.defaultLocale,
      });
      out.replaceChildren(
        el("h2", mail.subject),
        el("pre", mail.text ?? ""),
        ...(mail.html ? [viewFrame(ui, mail)] : []),
      );
    };
    const save = async () => {
      const definition = parse(source);
      if (!definition) return;
      return change(
        {
          action: "draft",
          definition,
          revision:
            definition.key === d.key &&
            definition.contractVersion === d.contractVersion
              ? revision
              : 0,
        },
        definition.key + " · " + definition.contractVersion,
      );
    };
    form.append(
      advanced,
      field(t("Örnek değerler · JSON", "Sample values · JSON"), sample),
      box(
        "tools",
        button(t("Önizle", "Preview"), preview),
        ...(!ui.readonly
          ? [button(t("Taslağı kaydet", "Save draft"), save, "primary")]
          : []),
      ),
      out,
    );
    panel.replaceChildren(form);
    name.focus();
  }
  if (user.testing) tabs.append(button(title, trial));
  if (user.designs) {
    tabs.append(button(listTitle, () => list()));
    if (!ui.readonly)
      tabs.append(
        button(t("Yeni şablon", "New template"), () =>
          edit({
            key: "notice",
            name: t("Bildirim", "Notice"),
            class: "notification",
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
          }),
        ),
      );
  }
  if (user.testing) {
    trial();
    return root;
  }
  return list().then(() => root);
}
