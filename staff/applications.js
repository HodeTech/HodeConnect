// All mutations use the existing session, operation receipt and reauthentication flow.
export async function applications(ui, user, controls, navigate) {
  const {
    box,
    button,
    el,
    t,
    command,
    confirmChange,
    select,
    setDirty,
    notice,
    leave,
  } = ui;
  const data = await command("applicationStatus"),
    inv = data.inventory;
  const root = box("stack applications"),
    list = box("stack"),
    detail = box("stack");
  const phases = {
    draft: t("Taslak", "Draft"),
    closed: t("Kapalı · kurulum bekliyor", "Closed · awaiting setup"),
    requested: t("Yayın bekliyor", "Pending publication"),
  };
  const admin = user.role === "admin" && !user.readonly;
  const h = (text) => el("h2", text);
  const hint = (text) => el("p", text, "hint");
  const listTitle = t("Uygulamalar", "Applications");
  const heading = box("row", el("h1", listTitle));
  if (admin && data.create)
    heading.append(
      button(
        t("+ Yeni uygulama", "+ New application"),
        () => wizard(null, false),
        "primary",
      ),
    );
  root.append(
    heading,
    box(
      "card",
      el("strong", user.scope, "mono"),
      hint(
        t(
          "Seçili ortamın kayıtları. Ürün değiştirmek için üst menüden kapsamı seçin.",
          "Records in the selected environment. Switch scope in the header to change product.",
        ),
      ),
    ),
    list,
    detail,
  );
  const panel = await controls();
  const existing = panel.querySelector("h1");
  if (existing) existing.replaceWith(h(existing.textContent));

  const budget = (s) =>
    t("Saniye", "Second") +
    " " +
    s.second +
    " · " +
    t("24 saat", "24 hours") +
    " " +
    s.day +
    " · " +
    s.monthlyMicros / 1e6 +
    " USD / " +
    t("ay", "month");
  const grant = (g) =>
    box(
      "stack",
      el(
        "strong",
        g.sender + "  /  " + g.key + " v" + g.version + " · " + g.locale,
      ),
      el("small", g.id + " · " + g.parameters.join(", ")),
      hint(g.example),
    );
  const about = box(
    "card",
    h(t("Şablon izinleri", "Template grants")),
    ...inv.grants.map(grant),
  );
  const cap = box(
    "card",
    h(t("Kota ve bütçe", "Quota and budget")),
    hint(
      t("Kurulu üst sınırlar · ", "Installed ceilings · ") +
        inv.tariff.revision,
    ),
    el("strong", budget(inv.limits)),
    button(t("Teslimat raporu", "Delivery report"), () =>
      navigate("report", true),
    ),
  );
  const menu = box("row");
  const content = box("stack");
  const pages = [
    [t("Genel bakış ve API anahtarları", "Overview and API keys"), panel],
    [t("Şablon izinleri", "Template grants"), about],
    [t("Kota ve bütçe", "Quota and budget"), cap],
  ];
  function tab(i) {
    content.replaceChildren(pages[i][1]);
    Array.from(menu.children).forEach((b, j) =>
      b.setAttribute("aria-current", String(j === i)),
    );
  }
  pages.forEach(([title], i) => menu.append(button(title, () => tab(i))));
  detail.append(menu, content);
  tab(0);
  if (user.role !== "admin") return root;
  const search = el("input");
  search.placeholder = t("Ad veya teknik kapsam", "Name or technical scope");
  search.setAttribute("aria-label", search.placeholder);
  const phase = select(
    [["", t("Tüm durumlar", "All states")], ...Object.entries(phases)],
    t("Durum", "Status"),
  );
  const provider = select(
    [["", t("Tüm rotalar", "All routes")], ...inv.routes.map((x) => [x, x])],
    t("Sağlayıcı", "Provider"),
  );
  const results = box("stack");
  list.append(
    box(
      "row",
      search,
      phase,
      provider,
      button(t("Filtrele", "Filter"), async () =>
        rows(await command("applicationStatus", filters())),
      ),
    ),
    results,
  );
  const filters = () => ({
    phase: phase.value || undefined,
    provider: provider.value || undefined,
    search: search.value,
  });
  function rows(page) {
    results.replaceChildren();
    if (!page.items.length)
      results.append(
        hint(
          phase.value || search.value || provider.value
            ? t("Eşleşme yok", "No matches")
            : t("Henüz bir taslak yok.", "No drafts yet."),
        ),
      );
    for (const item of page.items) {
      const line = box(
        "row application-choice",
        box(
          "name",
          el("strong", item.spec.name),
          el("small", item.scope, "mono"),
          el(
            "small",
            item.spec.route +
              " · r" +
              item.revision +
              " · " +
              item.updated.slice(0, 16).replace("T", " ") +
              " UTC",
          ),
        ),
        el("span", phases[item.phase], "tag"),
      );
      if (admin && (item.scope === user.scope || item.phase === "draft"))
        line.append(
          button(t("İncele", "Review"), () =>
            wizard(item, item.scope === user.scope),
          ),
        );
      results.append(line);
    }
    if (page.more)
      results.append(
        button(t("Sonraki sayfa", "Next page"), async () =>
          rows(
            await command("applicationStatus", {
              ...filters(),
              after: page.items.at(-1).scope,
            }),
          ),
        ),
      );
  }
  rows(data);
  if (admin)
    heading.append(
      button(
        t("Bu uygulamayı düzenle", "Edit current application"),
        async () => {
          const page = await command("applicationStatus", {
            search: user.scope.split("/")[2],
          });
          const item = page.items.find((x) => x.scope === user.scope);
          if (!item && page.more) {
            notice(
              t(
                "Listeden ilgili sürümü açın.",
                "Open the revision from the list.",
              ),
              true,
            );
            return;
          }
          wizard(item, true);
        },
      ),
    );
  function wizard(item, installed) {
    const pages = [
      t("Uygulama ve ortam", "Application and environment"),
      t("İçerik ve gönderici", "Content and sender"),
      t("Erişim ve maliyet", "Access and cost"),
      t("Kontrol ve teslim", "Review and submit"),
    ];
    const s = structuredClone(
      item?.spec ?? {
        name: installed ? user.app : "",
        team: "",
        backup: "",
        purpose: "",
        grants: [],
        keys: [],
        copies: false,
        route: user.provider,
        second: 1,
        day: Math.min(100, inv.limits.day),
        monthlyMicros: Math.min(1000000, inv.limits.monthlyMicros),
      },
    );
    let slug = item?.scope.split("/")[2] ?? (installed ? user.app : "");
    const subject = () =>
      [user.organization, user.project, slug, user.environment].join("/");
    const old = [...root.childNodes];
    function back() {
      if (leave()) {
        setDirty(false);
        root.replaceChildren(...old);
        heading.querySelector("button")?.focus();
      }
    }
    const form = el("form", undefined, "card");
    form.oninput = () => setDirty(true);
    const title = h("");
    const current = el("strong", "", "mono");
    const formHead = box(
      "row",
      current,
      button(t("Listeye dön", "Back to list"), back),
    );
    root.replaceChildren(formHead, title, form);
    function field(name, label, max) {
      const input = el("input");
      input.name = name;
      input.required = true;
      input.maxLength = 64;
      input.value = name === "slug" ? slug : s[name];
      if (name === "slug") {
        input.pattern = "[a-z][a-z0-9\\-]{0,47}";
        input.readOnly = !!item || installed;
        input.title = t(
          "Küçük harfle başlayın. En fazla 48 küçük harf, rakam veya tire.",
          "Start with a lowercase letter. Up to 48 lowercase letters, digits or hyphens.",
        );
      } else if (max) {
        input.type = "number";
        input.min = 1;
        input.max = max;
        input.step = "1";
      } else
        input.pattern =
          "[\\p{L}\\p{M}\\p{N} ._\\(\\)\\-]*[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} ._\\(\\)\\-]*";
      input.oninput = () => {
        if (name === "slug") {
          slug = input.value;
          current.textContent = subject();
        } else s[name] = max ? input.valueAsNumber : input.value;
      };
      const wrap = el("label", label);
      wrap.append(input);
      form.append(wrap);
    }
    function check(group, value, child) {
      const input = el("input");
      input.type = "checkbox";
      input.checked = group === "copies" ? s.copies : s[group].includes(value);
      input.onchange = () => {
        if (group === "copies") s.copies = input.checked;
        else {
          s[group] = input.checked
            ? [...s[group], value]
            : s[group].filter((x) => x !== value);
          if (group === "grants") {
            s.copies = false;
            step(1);
            form
              .querySelectorAll("input")
              [inv.grants.findIndex((g) => g.id === value)]?.focus();
          }
        }
      };
      const wrap = el("label", undefined, "permission");
      wrap.append(input, child);
      form.append(wrap);
    }
    async function save(submit) {
      if (!form.reportValidity()) return;
      const label = submit
        ? installed
          ? t("Yayın talebi kaydet", "Request publication")
          : t("Kapalı oluştur", "Create closed")
        : t("Taslak kaydet", "Save draft");
      const change = await confirmChange(
        label,
        t("Gönderim yetkisi vermez.", "Does not enable dispatch."),
        subject(),
      );
      if (!change) return;
      const saved = await command("applicationSave", {
        ...change,
        subject: subject(),
        revision: item?.revision ?? 0,
        spec: s,
        submit,
      });
      setDirty(false);
      await navigate("controls");
      notice(phases[saved.phase] + " · " + subject() + " · r" + saved.revision);
    }
    function step(i) {
      current.textContent = subject();
      title.textContent = i + 1 + " / 4   " + pages[i];
      title.tabIndex = -1;
      form.replaceChildren();
      if (i === 0) {
        field("name", t("Görünen ad", "Display name"));
        field(
          "slug",
          t("Teknik ad · sonradan değişmez", "Technical ID · permanent"),
        );
        field("purpose", t("Amaç", "Purpose"));
        field("team", t("Sorumlu ekip", "Owner team"));
        field("backup", t("Yedek sorumlu", "Backup owner"));
        form.append(
          hint(
            t(
              "İki başlangıç yöneticisi hedefin dizin kurulumunda atanır.",
              "Two bootstrap administrators are assigned in the target directory.",
            ),
          ),
        );
      } else if (!installed && i < 3)
        form.append(
          hint(
            t(
              "Yeni kapsam kapalı oluşturulur. Gönderici, içerik ve anahtarlar yalnız kendi kurulumu doğrulanınca seçilebilir.",
              "New scopes start closed. Choose senders, content and keys after target setup.",
            ),
          ),
        );
      if (i === 1 && installed) {
        form.append(
          hint(
            t("Yanıt profili", "Reply profile") + " · " + (inv.reply ?? "—"),
          ),
        );
        for (const g of inv.grants) check("grants", g.id, grant(g));
        if (
          s.grants.length &&
          s.grants.every((id) =>
            inv.grants.some((g) => g.id === id && g.copies),
          )
        )
          check(
            "copies",
            "",
            el("span", t("CC ve BCC izni", "Allow CC and BCC")),
          );
      }
      if (i === 2) {
        if (installed) {
          form.append(
            hint(t("Her yetki için ayrı anahtar", "One credential per right")),
          );
          for (const k of inv.keys) check("keys", k, el("strong", k));
        }
        const route = select(
          inv.routes.map((x) => [x, x]),
          t("Rota", "Route"),
        );
        route.value = s.route;
        route.onchange = () => (s.route = route.value);
        form.append(
          el("span", t("Sağlayıcı", "Provider")),
          route,
          hint(t("Üst sınır", "Ceiling") + " · " + budget(inv.limits)),
        );
        field(
          "second",
          t("Alıcı / saniye", "Recipients / second"),
          inv.limits.second,
        );
        field(
          "day",
          t("Alıcı / 24 saat", "Recipients / 24 hours"),
          inv.limits.day,
        );
        field(
          "monthlyMicros",
          t(
            "Aylık mikro USD · 1 USD = 1.000.000",
            "Monthly micro USD · 1 USD = 1,000,000",
          ),
          inv.limits.monthlyMicros,
        );
      }
      if (i === 3) {
        form.append(
          el("strong", s.name + " · " + s.route),
          hint(s.purpose + " · " + s.team + " / " + s.backup),
          el("p", budget(s)),
        );
        for (const key of ["keys", "grants"])
          form.append(
            h(
              t(
                key === "keys" ? "API yetkileri" : "Şablonlar",
                key === "keys" ? "API rights" : "Templates",
              ),
            ),
            el("p", s[key].join(" · ") || "—"),
          );
        form.append(
          hint(
            "CC / BCC · " + (s.copies ? t("Açık", "Yes") : t("Kapalı", "No")),
          ),
        );
        if (item)
          for (const k of Object.keys(s))
            if (String(s[k]) !== String(item.spec[k]))
              form.append(
                el(
                  "p",
                  k +
                    " · " +
                    (String(item.spec[k]) || "—") +
                    " → " +
                    (String(s[k]) || "—"),
                ),
              );
        form.append(
          hint(
            t(
              "Gönderim açılmaz. Mevcut kuyruğun rotası değişmez.",
              "Dispatch stays unchanged. Queued work keeps its route.",
            ),
          ),
        );
      }
      const foot = box("row");
      if (i) foot.append(button(t("Geri", "Back"), () => step(i - 1)));
      foot.append(button(t("Taslak kaydet", "Save draft"), () => save(false)));
      const next = el(
        "button",
        i === 3
          ? installed
            ? t("Yayın talebi kaydet", "Request publication")
            : t("Kapalı oluştur", "Create closed")
          : t("İleri", "Next"),
        "primary",
      );
      next.type = "submit";
      foot.append(next);
      form.append(foot);
      form.onsubmit = (e) => {
        e.preventDefault();
        ui.run(() => (i === 3 ? save(true) : step(i + 1)));
      };
      title.focus();
    }
    step(0);
  }
  return root;
}
