// Archived demo editor. The active staff portal uses studio.js.
function focusResult(element) {
  element.tabIndex = -1;
  element.focus();
  element.scrollIntoView({ block: "nearest" });
}

export async function library(ui, user) {
  const {
    t,
    box,
    button,
    el,
    select,
    invalidField,
    command,
    notice,
    confirmChange,
    leave,
    setDirty,
  } = ui;
  const languages = ["tr-TR", "en-US"];
  const states = {
    published: t("Yayında", "Published"),
    draft: t("Taslak", "Draft"),
    disabled: t("Kapalı", "Disabled"),
  };
  function visibility(item) {
    if (!item.locales.length) return t("Gönderime kapalı", "No active grant");
    return item.active && item.latest !== item.active
      ? t("Yeni sürüm bekliyor", "Unpublished changes")
      : states[item.state];
  }
  const purpose = (key) =>
    ({
      "sign-in-code": t("Giriş kodu", "Sign-in code"),
      "monitor-change": t("Durum bildirimi", "Monitor change"),
      "renewal-reminder": t("Yenileme hatırlatması", "Renewal reminder"),
    })[key] ?? key;
  const owner = user.scope;
  const status = select(
    [
      ["", t("Tüm durumlar", "All states")],
      ...Object.entries(states),
      ["unavailable", t("Gönderim izni yok", "No active grant")],
    ],
    t("Durum", "State"),
  );
  const language = select(
    [["", t("Tüm diller", "All languages")], ...languages.map((l) => [l, l])],
    t("Dil", "Language"),
  );
  const sender = select(
    [["", t("Tüm göndericiler", "All senders")]],
    t("Gönderici", "Sender"),
  );
  const search = el("input");
  search.type = "search";
  search.placeholder = t("Şablon ara", "Search templates");
  search.setAttribute("aria-label", search.placeholder);
  const count = el("small");
  count.setAttribute("role", "status");
  const list = box("stack"),
    panel = box("stack");
  list.id = "list";
  const filters = el("details");
  filters.append(
    el("summary", t("Filtreler", "Filters")),
    box(
      "stack",
      status,
      language,
      sender,
      button(t("Filtreleri temizle", "Reset filters"), () => {
        search.value = status.value = language.value = sender.value = "";
        choices();
        search.focus();
      }),
    ),
  );
  const root = box(
    "stack studio",
    box(
      "row section-heading",
      box(
        "name",
        el("small", user.organization + " / " + user.app, "kicker"),
        el("h1", t("Şablonlar", "Templates")),
      ),
      box(
        "product-label",
        el("small", t("Ürün", "Product")),
        el("strong", user.project),
        el("span", user.environment, "tag"),
      ),
    ),
    box(
      "grid studio-layout",
      box(
        "card studio-shelf",
        box("row", el("h2", t("Kütüphane", "Library")), count),
        search,
        filters,
        list,
      ),
      panel,
    ),
  );
  panel.classList.add("studio-work");
  let items, selected;
  const normalize = (value) =>
    value.trim().toLowerCase().replaceAll("ı", "i").replaceAll("\u0307", "");
  function choices() {
    list.replaceChildren();
    for (const item of items) {
      if (
        !normalize(
          [
            item.id,
            item.sender,
            item.owner,
            item.key,
            purpose(item.key),
            ...item.brands.map((b) => b.name),
          ].join(" "),
        ).includes(normalize(search.value)) ||
        (status.value &&
          status.value !==
            (item.locales.length ? item.state : "unavailable")) ||
        (language.value && !item.locales.includes(language.value)) ||
        (sender.value && item.sender !== sender.value)
      )
        continue;
      const b = button("", () => open(item.id), "choice");
      b.append(
        el("small", user.project + " · " + item.sender, "choice-product"),
        el(
          "strong",
          item.id.startsWith("custom.")
            ? item.id.slice(7)
            : (purpose(item.key) ?? item.id),
        ),
        el("small", item.id, "mono"),
      );
      b.append(
        el(
          "small",
          visibility(item) + " · v" + item.latest,
          "choice-state " + item.state,
        ),
      );
      b.setAttribute("aria-current", String(item.id === selected));
      list.append(b);
    }
    count.textContent =
      list.childElementCount +
      " / " +
      items.length +
      t(" şablon", " templates");
    if (!list.childElementCount)
      list.append(
        el(
          "p",
          items.length
            ? t("Eşleşme yok.", "No matching templates.")
            : t("Şablon yok.", "No templates."),
        ),
      );
    if (
      selected &&
      !list.querySelector('[aria-current="true"]') &&
      items.length
    )
      list.append(
        el(
          "small",
          t(
            "Açık şablon filtre dışında.",
            "The open template is outside this filter.",
          ),
        ),
      );
  }
  search.oninput = choices;
  for (const s of [sender, status, language]) s.onchange = choices;
  const version = (id, v) => command("version", { id, version: v });
  async function refresh(id) {
    items = (await command("list")).items;
    if (!owner || items.some((item) => item.owner !== owner))
      throw Object.assign(new Error("Unavailable template owner"), {
        status: 403,
      });
    items.sort((a, b) => Number(!a.locales.length) - Number(!b.locales.length));
    const priorSender = sender.value;
    sender.length = 1;
    const senders = [
      ...new Set(items.map((item) => item.sender).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "en"));
    for (const value of senders) sender.add(new Option(value, value));
    if (senders.includes(priorSender)) sender.value = priorSender;
    selected =
      items.find((x) => x.id === id)?.id ??
      items.find((x) => x.locales.length)?.id ??
      items[0]?.id;
    choices();
    if (selected) await open(selected);
    else
      panel.replaceChildren(
        el("p", t("İzinli şablon yok.", "No approved template.")),
      );
  }
  async function open(id, creating = false) {
    if (!leave()) return;
    panel.inert = true;
    try {
      await loadTemplate(id, creating);
    } finally {
      panel.inert = false;
    }
    panel.querySelector("h2")?.focus();
  }
  function templateHeader({ creating, id, head, schema, brands }) {
    const title = el("h2", creating ? t("Yeni şablon", "New template") : id);
    title.tabIndex = -1;
    const name = el("input");
    name.placeholder = "custom.outage";
    name.maxLength = 55;
    name.dataset.field = "id";
    name.dataset.hint = t(
      "custom. ile başlayın. Küçük İngilizce harf, rakam veya tire kullanın.",
      "Start with custom. and use lowercase letters, digits or hyphens.",
    );
    const published = head.active ? "v" + head.active : "—";
    const state = head.locales.length ? head.state : "disabled";
    const versionBadge = el(
      "span",
      creating ? t("Yeni taslak", "New draft") : visibility(head),
      "pill " +
        (creating || (head.active && head.latest !== head.active)
          ? "draft"
          : state),
    );
    const info = box(
      "card studio-info",
      box(
        "row",
        box(
          "name",
          el("small", user.project + " / " + purpose(schema.key), "kicker"),
          title,
        ),
        versionBadge,
      ),
      box(
        "facts",
        box(
          "fact",
          el("small", t("Gönderici", "Sender")),
          el("b", schema.sender),
        ),
        box(
          "fact",
          el("small", t("Sözleşme", "Contract")),
          el("b", schema.key + " · v" + schema.version),
        ),
        box(
          "fact",
          el("small", t("Yayında / Son kayıt", "Published / Latest")),
          el("b", creating ? "—" : published + " / v" + head.latest),
        ),
      ),
      el("small", t("Sahip · ", "Owner · ") + owner, "mono"),
    );
    if (creating)
      info.append(
        el("p", t("Kaynak · ", "Source · ") + id + " v" + head.latest),
      );
    const brandDetails = el("details", undefined, "brand-details");
    brandDetails.append(el("summary", t("Marka ve logo", "Brand and logo")));
    if (!brands.length)
      brandDetails.append(
        el("p", t("Etkin marka izni yok.", "No active brand grant.")),
      );
    for (const b of brands)
      brandDetails.append(
        box(
          "row",
          el("b", b.name),
          el("span", b.locales.join(" · ")),
          el("span", b.logo ?? b.mark ?? t("Metin", "Text")),
        ),
      );
    if (brands.length)
      brandDetails.append(
        el(
          "p",
          t(
            "Önizleme, ürünün onaylı markasını kullanır. Logo veya marka harfini ürün kataloğunda yönetin. Harici resim adresi eklemeyin.",
            "Preview uses the approved product brand. Manage the logo or monogram in the product catalog. Do not add remote image URLs.",
          ),
        ),
      );
    info.append(brandDetails);
    return { info, name, title, versionBadge };
  }
  async function loadTemplate(id, creating) {
    const head = await command("head", { id });
    const saved = await version(id, head.latest);
    const schema = saved.definition;
    const record = items.find((x) => x.id === id);
    if (!record || record.owner !== owner || record.base !== head.base)
      throw Object.assign(new Error("Template version changed"), {
        status: 409,
      });
    const brands = record.brands;
    let expected = head.revision,
      changed = creating;

    const { info, name, title, versionBadge } = templateHeader({
      creating,
      id,
      head,
      schema,
      brands,
    });
    const label = (text, input) => {
      const l = el("label", text);
      l.append(input);
      return l;
    };
    if (creating)
      info.append(
        label(
          t(
            "Yeni kimlik · custom. ile başlayın",
            "New ID · start with custom.",
          ),
          name,
        ),
      );
    else if (head.locales.length && !ui.readonly)
      info.append(
        button(t("Bu kaynaktan yeni şablon", "Create from source"), () =>
          open(id, true),
        ),
      );
    if (!head.locales.length)
      info.append(
        el(
          "p",
          t(
            "Etkin dil izni olmadığı için önizleme, kayıt ve yayın kapalı.",
            "Preview, save and publish require an active locale.",
          ),
        ),
      );
    function parameters() {
      const params = box(
        "stack",
        el("h3", t("API parametreleri", "API parameters")),
      );
      for (const [key, v] of Object.entries(schema.variables.properties)) {
        const types = [
          v.type ?? (v.const !== undefined ? typeof v.const : null),
          v.const !== undefined ? "= " + v.const : null,
          v.format,
          v.enum?.join(" / "),
          v.minimum != null ? "≥ " + v.minimum : null,
          v.maximum != null ? "≤ " + v.maximum : null,
          v.maxLength ? t("en çok ", "max ") + v.maxLength : null,
        ].filter(Boolean);
        params.append(
          box(
            "row",
            el("code", key),
            el(
              "small",
              types.join(" · ") +
                (schema.variables.required?.includes(key)
                  ? t(" · zorunlu", " · required")
                  : ""),
            ),
          ),
        );
      }
      const rules = el("details");
      rules.append(
        el("summary", t("Parametre kuralları", "Parameter rules")),
        el("pre", JSON.stringify(schema.variables, null, 2)),
      );
      params.append(
        rules,
        el("h3", t("Gövde belirteçleri", "Body placeholders")),
        el(
          "p",
          t(
            "Gövde tek satır olmalı. Her belirteci bir kez kullanın. HTML ve bağlantı eklemeyin.",
            "Use a single-line body and each placeholder once. No HTML or links.",
          ),
        ),
        el("code", schema.placeholders.map((k) => "{{" + k + "}}").join("  ")),
      );
      return params;
    }
    const docs = el("details", undefined, "card docs-panel");
    docs.append(
      el(
        "summary",
        t("Parametreler ve API sözleşmesi", "Parameters and API contract"),
      ),
      parameters(),
      el(
        "small",
        t("Kaynak · ", "Source · ") + head.base + " · r" + head.revision,
      ),
    );

    const example = el("pre", undefined, "template-example");
    const canShare =
      !creating && head.active && head.locales.length && saved.sample;
    let copyExample;
    if (canShare) {
      copyExample = button(t("Örneği kopyala", "Copy example"), async () => {
        try {
          await navigator.clipboard.writeText(example.textContent);
          notice(t("Örnek kopyalandı.", "Example copied."));
        } catch {
          const selection = window.getSelection();
          selection?.selectAllChildren(example);
          notice(t("Seçili örneği kopyalayın.", "Copy the selected example."));
        }
      });
      docs.append(
        box(
          "row",
          el(
            "h3",
            t("Yayındaki sürüm · template", "Published version · template"),
          ),
          copyExample,
        ),
        el(
          "p",
          t(
            "Örnek verilerle yalnız yayındaki sürümü gösterir. Gönderimden önce uygulamanızın /v2/templates yanıtını doğrulayın.",
            "Shows the published version with sample data. Verify your application’s /v2/templates response before sending.",
          ),
        ),
        example,
      );
    }
    const copy = structuredClone(schema.copy);
    const fields = box("stack studio-fields"),
      preview = box("stack"),
      comparison = box("stack"),
      history = box("stack"),
      conflict = box("stack");
    conflict.dataset.conflict = "";
    const inputs = [];
    const tabs = box("tools locale-tabs");
    const changeLocale = (l) => {
      if (canShare) {
        example.hidden = !head.locales.includes(l);
        copyExample.disabled = example.hidden;
        example.textContent = example.hidden
          ? ""
          : JSON.stringify(
              {
                key: schema.key,
                version: schema.version,
                content: { id, version: head.active },
                locale: l,
                variables: saved.sample,
              },
              null,
              2,
            );
      }
      for (const tab of tabs.children)
        tab.setAttribute("aria-pressed", String(tab.dataset.locale === l));
      for (const card of fields.children) card.hidden = card.lang !== l;
    };
    function addPlaceholders(input, tokens) {
      input.rows = 5;
      for (const param of schema.placeholders) {
        const token = "{{" + param + "}}";
        const chip = button(token, () => {
          const index = input.value.indexOf(token);
          input.focus();
          if (index >= 0) input.setSelectionRange(index, index + token.length);
          else if (
            !input.readOnly &&
            input.value.length + token.length <= input.maxLength
          ) {
            input.setRangeText(
              token,
              input.selectionStart,
              input.selectionStart,
              "end",
            );
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
        tokens.append(chip);
      }
    }
    function renderTranslation(card, locale, key) {
      const input = el(key === "body" ? "textarea" : "input");
      input.readOnly = !!ui.readonly || !head.locales.length;
      inputs.push(input);
      input.dataset.field = "copy." + locale + "." + key;
      input.value = copy[locale][key];
      input.lang = locale;
      input.required = true;
      input.dataset.hint =
        key === "subject"
          ? t(
              "Konu 1–120 karakter olmalı. Belirteç, adres, HTML veya bağlantı kullanmayın.",
              "Use 1–120 characters without placeholders, addresses, HTML or links.",
            )
          : t(
              "Gövde 1–1000 karakter ve tek satır olmalı. Yalnız listelenen belirteçleri birer kez kullanın. Kenar boşluğu, adres, HTML veya bağlantı eklemeyin.",
              "Use one line of 1–1000 characters, with each listed placeholder exactly once. Avoid surrounding whitespace, addresses, HTML and links.",
            );
      input.maxLength = key === "subject" ? 120 : 1000;
      const counter = el("small", undefined, "field-count");
      const tokens = box("tools token-tools");
      const usage = () => {
        counter.textContent = input.value.length + " / " + input.maxLength;
        for (const chip of tokens.children) {
          const n = input.value.split(chip.textContent).length - 1;
          chip.dataset.count = String(n);
          const used =
            n === 1
              ? t("Metinde bul", "Locate in body")
              : t("Birden fazla kullanılmış", "Used more than once");
          chip.title = n === 0 ? t("İmlece ekle", "Insert at cursor") : used;
          chip.setAttribute(
            "aria-label",
            chip.textContent + " · " + chip.title,
          );
        }
      };
      if (key === "body") addPlaceholders(input, tokens);
      usage();
      input.addEventListener("reveal", () => changeLocale(locale));
      input.oninput = () => {
        usage();
        versionBadge.textContent = t("Kaydedilmedi", "Unsaved");
        versionBadge.className = "pill review";
        copy[locale][key] = input.value;
        changed = true;
        setDirty(true);
        preview.replaceChildren();
        comparison.replaceChildren();
      };
      card.append(
        label(
          (key === "subject" ? t("Konu", "Subject") : t("Gövde", "Body")) +
            " · " +
            locale,
          input,
        ),
        counter,
      );
      if (key === "body")
        card.append(
          el(
            "small",
            t(
              "Her değişkeni bir kez kullanın. Metinde bulmak veya eksikse eklemek için seçin.",
              "Use each placeholder once. Select to locate or insert a missing one.",
            ),
          ),
          tokens,
        );
    }
    function renderFields() {
      for (const locale of languages) {
        const card = box("stack translation");
        card.lang = locale;
        const tab = button(
          locale === "tr-TR" ? "Türkçe" : "English · US",
          () => {
            changeLocale(locale);
          },
        );
        tab.dataset.locale = locale;
        tabs.append(tab);
        for (const key of ["subject", "body"]) {
          renderTranslation(card, locale, key);
        }
        fields.append(card);
      }
    }
    renderFields();
    changeLocale(
      head.locales.includes("tr-TR") ? "tr-TR" : (head.locales[0] ?? "tr-TR"),
    );
    function complete() {
      const empty = inputs.find((input) => !input.value.trim());
      if (!empty) return true;
      invalidField(empty, t("Bu alan zorunludur.", "This field is required."));
      return false;
    }
    function compare(remote, v) {
      comparison.replaceChildren(
        el("h2", t("Karşılaştırma", "Comparison") + " · v" + v),
      );
      for (const l of languages) {
        const block = box("card", el("h3", l));
        for (const k of ["subject", "body"]) {
          const a = remote[l][k],
            b = copy[l][k];
          block.append(
            el(
              "strong",
              k === "body" ? t("Gövde", "Body") : t("Konu", "Subject"),
            ),
          );
          if (a === b) block.append(el("p", t("Aynı", "Unchanged")));
          else
            block.append(
              box(
                "pair",
                box("stack", el("small", t("Kayıtlı", "Saved")), el("pre", a)),
                box(
                  "stack",
                  el("small", t("Editörde", "In editor")),
                  el("pre", b),
                ),
              ),
            );
        }
        for (const line of block.querySelectorAll("pre")) line.lang = l;
        comparison.append(block);
      }
      focusResult(comparison.querySelector("h2"));
    }
    const save = button(
      creating
        ? t("Taslak oluştur", "Create draft")
        : t("Yeni sürüm kaydet", "Save version"),
      () =>
        mutate(
          creating ? "create" : "save",
          save.textContent,
          t(
            "Yeni bir taslak kaydedilir. Yayın değişmez.",
            "Save a new draft. Publication stays unchanged.",
          ),
        ),
      "primary",
    );
    save.disabled = ui.readonly || !head.locales.length;
    function mustSave(action) {
      if (changed && !["create", "save"].includes(action)) {
        notice(
          t(
            "Önce metni kaydedin veya değişiklikleri geri alın.",
            "Save or discard changes first.",
          ),
          true,
        );
        return true;
      }
      return false;
    }
    async function handleConflict(action, e) {
      if (e.status === 409 && !["create", "save"].includes(action)) {
        await open(id);
        notice(
          t(
            "Durum değişti. Güncel kayıt yüklendi.",
            "State changed. Latest record loaded.",
          ),
          true,
        );
        return;
      }
      if (e.status === 412) {
        save.disabled = true;
        history.inert = true;
        if (action !== "save") {
          await open(id);
          notice(
            t(
              "Güncel durum yüklendi. İşlem uygulanmadı.",
              "Current status loaded. Nothing changed.",
            ),
            true,
          );
          return;
        }
        conflict.replaceChildren(
          box(
            "card",
            el(
              "strong",
              t(
                "Sunucuda daha yeni bir kayıt var.",
                "A newer revision exists.",
              ),
            ),
            button(t("Yeniden karşılaştır", "Compare again"), async () => {
              const latest = await command("head", { id });
              compare(
                (await version(id, latest.latest)).definition.copy,
                latest.latest,
              );
              conflict.replaceChildren(
                box(
                  "card",
                  el("p", states[latest.state] + " · r" + latest.revision),
                  button(
                    t(
                      "Yeni kayıt üzerine taslağımı kaydetmeye izin ver",
                      "Allow saving my draft on the newer revision",
                    ),
                    () => {
                      expected = latest.revision;
                      save.disabled = false;
                      conflict.replaceChildren();
                      save.focus();
                    },
                  ),
                ),
              );
              conflict.querySelector("button").focus();
            }),
          ),
        );
      }
      throw e;
    }
    async function mutate(action, label, warning, v) {
      if (mustSave(action)) return;
      const target = creating ? name.value : id;
      if (creating && !/^custom\.[a-z][a-z0-9-]{0,47}$/.test(target)) {
        invalidField(
          name,
          t("Örnek kimlik · custom.outage", "Example ID · custom.outage"),
        );
        return;
      }
      if (["create", "save"].includes(action) && !complete()) return;
      const confirm = await confirmChange(
        label,
        target + (v ? " · v" + v : "") + " — " + warning,
      );
      if (!confirm) return;
      const data = {
        id: target,
        ...confirm,
        ...(creating
          ? { base: head.base }
          : { revision: action === "save" ? expected : head.revision }),
        ...(v ? { version: v } : {}),
        ...(["create", "save"].includes(action) ? { copy } : {}),
      };
      panel.inert = true;
      let applied;
      try {
        applied = await command(action, data);
      } catch (e) {
        return await handleConflict(action, e);
      } finally {
        panel.inert = false;
      }
      setDirty(false);
      panel.replaceChildren();
      list.replaceChildren();
      const message =
        t("İşlem kaydedildi.", "Change recorded.") +
        " " +
        target +
        (applied.revision ? " · r" + applied.revision : "");
      async function reload() {
        try {
          await refresh(target);
          notice(message);
        } catch (e) {
          if (e.status === 401) throw e;
          list.replaceChildren();
          panel.replaceChildren(
            box(
              "card",
              el("h2", message),
              el(
                "p",
                t(
                  "Liste yenilenemedi. İşlemi tekrar göndermeyin.",
                  "Refresh failed. Do not repeat the change.",
                ),
              ),
              button(t("Listeyi yenile", "Refresh list"), reload),
            ),
          );
          panel.querySelector("button").focus();
        }
      }
      await reload();
    }
    const locale = select(
      head.locales.map((l) => [l, l]),
      t("Önizleme dili", "Preview language"),
      () => {
        preview.replaceChildren();
        changeLocale(locale.value);
      },
    );
    const show = button(t("Önizle", "Preview"), async () => {
      preview.replaceChildren();
      if (!complete()) return;
      const snapshot = JSON.stringify(copy),
        language = locale.value,
        current = () =>
          snapshot === JSON.stringify(copy) && language === locale.value;
      let result;
      try {
        result = await command("preview", {
          id,
          locale: language,
          version: head.latest,
          copy,
        });
      } catch (e) {
        if (e.status === 422 && !current()) return;
        throw e;
      }
      if (!current()) return;
      const frame = el("iframe");
      frame.title = t("Yalıtılmış e-posta", "Isolated email");
      frame.setAttribute("sandbox", "");
      frame.referrerPolicy = "no-referrer";
      const documentView = new DOMParser().parseFromString(
        result.html,
        "text/html",
      );
      for (const anchor of documentView.querySelectorAll("a"))
        anchor.replaceWith(...anchor.childNodes);
      frame.srcdoc =
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'\">" +
        documentView.documentElement.outerHTML;
      preview.append(
        box(
          "card",
          el("h2", result.subject),
          el(
            "p",
            t(
              "Sentetik veriler · Bağlantılar kapalı",
              "Synthetic data · Links disabled",
            ),
          ),
          box(
            "tools",
            button(
              t("Dar · 320", "Narrow · 320"),
              () => (frame.style.width = "320px"),
            ),
            button(t("Geniş", "Wide"), () => (frame.style.width = "100%")),
          ),
          frame,
          el("h3", t("Düz metin", "Plain text")),
          el("pre", result.text),
        ),
      );
      for (const content of preview.querySelectorAll("h2,pre"))
        content.lang = language;
      focusResult(preview.querySelector("h2"));
    });
    show.disabled = !head.locales.length;
    locale.value = head.locales.includes("tr-TR")
      ? "tr-TR"
      : (head.locales[0] ?? "");
    for (const tab of tabs.children)
      tab.addEventListener("click", () => {
        if (head.locales.includes(tab.dataset.locale))
          locale.value = tab.dataset.locale;
        preview.replaceChildren();
      });
    const actions = box(
      "tools edit-actions",
      locale,
      show,
      save,
      button(t("Değişiklikleri geri al", "Discard changes"), () => open(id)),
    );
    if (!creating) await lifecycle();
    async function lifecycle() {
      const v = el("input");
      v.type = "number";
      v.min = "1";
      v.max = head.latest;
      v.value = head.latest;
      const compareTo = button(
        t("Sürümü karşılaştır", "Compare version"),
        async () => {
          const n = Number(v.value);
          compare((await version(id, n)).definition.copy, n);
        },
      );
      const publish = button(
        t("Yayınla / geri dön", "Publish / restore"),
        async () => {
          const n = Number(v.value);
          if (n === head.active || !v.checkValidity() || !n) {
            notice(
              t(
                "Yayından farklı geçerli bir sürüm seçin.",
                "Select another valid version.",
              ),
              true,
            );
            return;
          }
          if (mustSave("publish")) return;
          const selected = await version(id, n);
          compare(selected.definition.copy, n);
          await mutate(
            "publish",
            n < head.latest
              ? t("Önceki sürümü yayınla", "Restore earlier version")
              : t("Yayınla", "Publish"),
            t(
              "Yeni işler bu sürümü kullanacak. Eski işler korunur.",
              "New jobs use this version. Queued jobs retain their version.",
            ),
            n,
          );
        },
      );
      publish.disabled = ui.readonly || !head.locales.length;
      const tools = box(
        "tools",
        label(t("Sürüm", "Version"), v),
        compareTo,
        publish,
      );
      if (!ui.readonly && head.active)
        tools.append(
          button(
            t("Kapat", "Disable"),
            () =>
              mutate(
                "disable",
                t("Şablonu kapat", "Disable template"),
                t(
                  "Yeni işler kapanır. Bekleyen işlerin izni kalıcı olarak geri çekilir. Aktarılanlar geri çağrılamaz.",
                  "Stops new jobs and permanently withdraws queued jobs. In-flight mail cannot be recalled.",
                ),
              ),
            "danger",
          ),
        );
      else if (!ui.readonly)
        tools.append(
          button(
            t("Sil", "Delete"),
            () =>
              mutate(
                "delete",
                t("Şablonu sil", "Delete template"),
                t(
                  "Kimlik kalıcı olarak ayrılır. Geçmiş korunur.",
                  "This ID is permanently reserved. History is retained.",
                ),
              ),
            "danger",
          ),
        );
      const log = box("stack");
      async function logs(before) {
        const page = await command("history", { id, before });
        for (const v of page.items)
          log.append(
            box(
              "row",
              el("b", "r" + v.revision + " · " + v.action),
              el(
                "small",
                v.changedAt +
                  " · " +
                  states[v.state] +
                  " · v" +
                  v.latest +
                  " / " +
                  (v.active ?? "—"),
              ),
            ),
          );
        if (page.nextBefore) {
          const more = button(t("Daha eski", "Earlier"), async () => {
            const start = log.childElementCount;
            await logs(page.nextBefore);
            focusResult(log.children[start] ?? log);
            more.remove();
          });
          log.append(more);
        }
      }
      if (head.active)
        actions.append(
          button(
            t("Yayındaki sürümle karşılaştır", "Compare with live"),
            async () =>
              compare(
                (await version(id, head.active)).definition.copy,
                head.active,
              ),
          ),
        );
      await logs();
      history.append(
        box(
          "card",
          el("h2", t("Sürümler ve işlem geçmişi", "Versions and history")),
          tools,
          log,
        ),
      );
    }
    selected = id;
    choices();
    setDirty(changed);
    const mode = el("small", t("Konu ve gövde", "Subject and body"), "kicker");
    panel.replaceChildren(
      info,
      box("card compose", box("row", mode, tabs), fields, actions),
      conflict,
      preview,
      comparison,
      docs,
      history,
    );
    title.tabIndex = -1;
  }
  await refresh();
  return root;
}
