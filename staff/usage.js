function csv(rows) {
  const quote = (x) =>
    '"' +
    String(x ?? "")
      .replace(/^[\s=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const keys = Object.keys(rows[0]);
  const data = [keys, ...rows.map((r) => keys.map((k) => r[k]))]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", data], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "hodeconnect-usage.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function makeInput(el) {
  return (type, value = "") => {
    const x = el("input");
    x.type = type;
    x.value = value;
    return x;
  };
}
export async function usage(ui, user) {
  const { t, box, el, select, button, command, notice } = ui;
  const input = makeInput(el);
  const field = (name, x) => {
    const l = el("label", name);
    l.append(x);
    return l;
  };
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const options = (name, list) =>
    select(
      list.map(([k, a, b]) => [k, t(a, b)]),
      name,
    );
  const zone = select(
    [
      ...new Set([
        local,
        "UTC",
        "Europe/Istanbul",
        "Europe/Berlin",
        "America/New_York",
        ...(Intl.supportedValuesOf?.("timeZone") ?? []),
      ]),
    ].map((z) => [z, z]),
    t("Saat dilimi", "Time zone"),
  );
  const delivery = options(t("Teslimat yolu", "Delivery route"), [
    ["", "Tümü · eski kayıtlar dahil", "All · includes older records"],
    ["synthetic", "Sentetik", "Synthetic"],
    ["provider", "Sağlayıcı", "Provider"],
  ]);
  const unit = options(t("Çözünürlük", "Interval"), [
    ["day", "Gün", "Day"],
    ["hour", "Saat", "Hour"],
    ["week", "Hafta", "Week"],
    ["month", "Ay", "Month"],
  ]);
  const basis = options(t("Zaman temeli", "Time basis"), [
    ["admitted", "Kabul edilen grup", "Admission cohort"],
    ["sent", "Gönderilen grup", "Sent cohort"],
    ["activity", "Dönemdeki hareket", "Activity"],
  ]);
  const mode = options(t("İçerik", "Content"), [
    ["", "Tümü", "All"],
    ["direct", "Şablonsuz", "Direct"],
    ["template", "Şablonlu", "Template"],
    ["legacy", "Eski sürüm", "Legacy"],
  ]);
  const editor = user.role === "editor";
  const memory = ui.sessionView;
  if (editor) {
    mode.value = "template";
    mode.disabled = true;
  }
  const start = input("datetime-local"),
    end = input("datetime-local"),
    locale = input("search"),
    category = input("search"),
    variant = input("search"),
    key = input("search"),
    contract = input("number"),
    edition = input("number"),
    sender = input("search");
  for (const [field, node] of Object.entries({
    start,
    end,
    zone,
    key,
    locale,
    category,
    variant,
    contractVersion: contract,
    contentVersion: edition,
    senderProfile: sender,
  }))
    node.dataset.field = field;
  key.maxLength = 96;
  sender.maxLength = category.maxLength = 64;
  variant.maxLength = 9;
  variant.inputMode = "numeric";
  locale.maxLength = 255;
  contract.min = edition.min = "1";
  const syncMode = () => {
    category.disabled = variant.disabled =
      editor || ["legacy", "template"].includes(mode.value);
    if (category.disabled) category.value = variant.value = "";
    key.disabled = mode.value === "direct";
    edition.disabled = key.disabled;
    contract.disabled = key.disabled || mode.value === "legacy";
    for (const x of [key, contract, edition]) if (x.disabled) x.value = "";
  };
  mode.onchange = syncMode;
  const setDays = (n) => {
    const right = Math.ceil(Date.now() / 60000) * 60000;
    start.value = new Date(right - n * 86400000).toISOString().slice(0, 16);
    end.value = new Date(right).toISOString().slice(0, 16);
  };
  setDays(7);
  const selections = {
    start,
    end,
    zone,
    unit,
    basis,
    mode,
    delivery,
    sender,
    category,
    variant,
    key,
    locale,
    contract,
    edition,
  };
  if (memory.usage) {
    for (const [field, control] of Object.entries(selections))
      control.value = memory.usage[field];
    syncMode();
  }
  const filters = box(
    "hc-fields",
    field(t("Başlangıç · UTC", "Start · UTC"), start),
    field(t("Bitiş hariç · UTC", "Until exclusive · UTC"), end),
    field(t("Gruplama dilimi", "Group in"), zone),
    field(t("Dönem", "Interval"), unit),
    field(t("Zaman temeli", "Time basis"), basis),
    field(t("İçerik", "Content"), mode),
    field(t("Teslimat yolu", "Delivery route"), delivery),
    ...(editor
      ? []
      : [
          field(t("Bildirim türü", "Notification type"), category),
          field(t("Tür sürümü", "Type version"), variant),
        ]),
    field(t("Şablon anahtarı", "Template key"), key),
    field(t("Dil", "Locale"), locale),
    ...(editor ? [] : [field(t("Gönderen profili", "Sender profile"), sender)]),
    field(t("Sözleşme sürümü", "Contract version"), contract),
    field(t("İçerik sürümü", "Content version"), edition),
  );
  const extra = el("details", undefined, "usage-detail");
  const extraGrid = box("hc-fields", ...Array.from(filters.children).slice(4));
  const toggle = el("summary");
  extra.append(toggle, extraGrid);
  const detailFields = [...extraGrid.querySelectorAll("input,select")];
  function describeFilters() {
    const count = detailFields.filter(
      (x) => !x.disabled && x.value !== x.options?.[0].value && x.value,
    ).length;
    toggle.textContent =
      t(
        "İçerik, profil ve teslimat filtreleri",
        "Content, profile and delivery filters",
      ) + (count ? " · " + count + " " + t("etkin", "active") : "");
    return count;
  }
  extra.open = !!describeFilters();
  for (const x of detailFields)
    x.addEventListener("reveal", () => {
      extra.open = true;
    });
  extra.oninput = () => {
    markPending();
    describeFilters();
  };
  extra.onchange = describeFilters;
  const filtersPanel = box("card stack filter-panel");
  const controls = box(
    "tools",
    ...[1, 7, 30].map((n) =>
      button(n + t(" gün", " days"), () => {
        setDays(n);
        return load();
      }),
    ),
    button(t("Uygula", "Apply"), () => load(), "primary"),
    button(t("Filtreleri temizle", "Clear filters"), () => {
      unit.selectedIndex = basis.selectedIndex = zone.selectedIndex = 0;
      delivery.value = "";
      mode.value = editor ? "template" : "";
      syncMode();
      category.value =
        variant.value =
        locale.value =
        key.value =
        sender.value =
        contract.value =
        edition.value =
          "";
      return load();
    }),
  );
  const changed = el(
    "p",
    t(
      "Filtreler değişti. Tabloyu ve CSV verisini güncellemek için Uygula’yı seçin.",
      "Filters changed. Select Apply to update the table and CSV.",
    ),
    "attention",
  );
  changed.setAttribute("role", "status");
  changed.hidden = true;
  function markPending() {
    changed.hidden = false;
    const download = body.querySelector("[data-download]");
    if (download) download.disabled = true;
  }
  filters.oninput = markPending;
  const body = box("stack");
  const overview = el("section");
  overview.hidden = true;
  const root = box(
    "stack",
    el("h1", t("Kullanım", "Usage")),
    el("p", user.scope, "mono"),
    filtersPanel,
    body,
    overview,
  );
  const jump = box("tools section-links");
  filtersPanel.append(
    box(
      "overview-head",
      el("h2", t("Rapor filtreleri", "Report filters")),
      controls,
    ),
    filters,
    extra,
    changed,
    jump,
  );
  filtersPanel.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.matches("input") && !e.isComposing) {
      e.preventDefault();
      ui.run(load);
    }
  };
  const names = {
    admitted: t("Kabul", "Admitted"),
    sent: t("Gönderilen", "Sent"),
    delivered: t("Teslim", "Delivered"),
    attempts: t("Deneme", "Attempts"),
    bounced: t("Ret", "Bounced"),
    failed: t("Başarısız", "Failed"),
    complained: t("Şikâyet", "Complaints"),
    pending: t("Bekleyen", "Pending"),
    stopped: t("Durdu", "Stopped"),
    suppressed: t("Engelli", "Suppressed"),
    uncertain: t("Belirsiz", "Uncertain"),
    intents: t("Gönderim isteği", "Submissions"),
    debit: t("Tutar · µUSD", "Debit · µUSD"),
    held: t("Ayrılan · µUSD", "Held · µUSD"),
  };
  const fmt = new Intl.NumberFormat(t("tr", "en"));
  const number = (n) => fmt.format(BigInt(n ?? 0));
  function table(label, rows, columns) {
    const node = el("table");
    node.append(el("caption", label));
    const head = node.createTHead().insertRow();
    for (const col of columns) {
      const h = el("th", col);
      h.scope = "col";
      head.append(h);
    }
    const grid = node.createTBody();
    const table = box("hc-table", node);
    const pageSize = 40;
    let offset = 0;
    const status = el("span");
    status.setAttribute("role", "status");
    const back = button(t("Önceki sayfa", "Previous page"), () =>
      page(offset - pageSize),
    );
    const next = button(t("Sonraki sayfa", "Next page"), () =>
      page(offset + pageSize),
    );
    if (rows.length > pageSize) {
      const nav = box("row", back, status, next);
      nav.setAttribute("role", "group");
      nav.setAttribute("aria-label", label);
      node.caption.tabIndex = -1;
      table.prepend(nav);
    }
    function page(start) {
      const forward = start > offset;
      offset = start;
      back.disabled = offset === 0;
      next.disabled = offset + pageSize >= rows.length;
      status.textContent =
        offset +
        1 +
        "–" +
        Math.min(offset + pageSize, rows.length) +
        " / " +
        rows.length;
      grid.replaceChildren();
      for (const row of rows.slice(offset, offset + pageSize)) {
        const line = grid.insertRow();
        row.forEach((v, i) => {
          const cell = i ? el("td") : el("th");
          if (!i) cell.scope = "row";
          cell.append(typeof v === "function" ? v() : v);
          cell.dataset.label = columns[i];
          line.append(cell);
        });
      }
      if (table.isConnected)
        ((forward && !next.disabled) || back.disabled ? next : back).focus();
    }
    page(0);
    return table;
  }

  const direct = t("Şablonsuz", "Direct");
  function validFilters() {
    for (const field of filtersPanel.querySelectorAll('[aria-invalid="true"]'))
      field.dispatchEvent(new Event("input"));
    if (
      (variant.value.trim() && !category.value.trim()) ||
      (category.value.trim() &&
        (key.value.trim() || contract.value || edition.value))
    ) {
      ui.invalidField(
        category,
        t(
          "Tür için şablon filtrelerini temizleyin ve tür adını girin.",
          "Clear template filters and enter the notification type.",
        ),
      );
      return false;
    }
    if (variant.value.trim() && !/^[1-9]\d{0,8}$/.test(variant.value.trim())) {
      ui.invalidField(
        variant,
        t(
          "Sürüm için 1 ile 999999999 arasında bir tam sayı girin.",
          "Enter an integer from 1 to 999999999 for the version.",
        ),
      );
      return false;
    }
    for (const [field, re] of [
      [category, /^[a-z][a-z0-9_-]{0,63}$/],
      [key, /^[a-z][a-z0-9_.-]{0,95}$/],
      [sender, /^[a-z][a-z0-9_-]{0,63}$/],
    ])
      if (field.value.trim() && !re.test(field.value.trim())) {
        ui.invalidField(
          field,
          t("Geçerli bir anahtar girin.", "Enter a valid key."),
        );
        return false;
      }
    if (locale.value.trim())
      try {
        locale.value = Intl.getCanonicalLocales(locale.value.trim())[0];
      } catch {
        ui.invalidField(
          locale,
          t("Dil etiketi geçersiz.", "Invalid language tag."),
        );
        return false;
      }
    return true;
  }
  function reportQuery(l, r) {
    return {
      start: new Date(l).toISOString(),
      end: new Date(r).toISOString(),
      zone: zone.value,
      interval: unit.value,
      basis: basis.value,
      compare: user.role === "admin",
      ...(locale.value.trim() && { locale: locale.value.trim() }),
      ...(category.value.trim() && {
        classification: {
          key: category.value.trim(),
          ...(variant.value.trim() && { version: variant.value.trim() }),
        },
      }),
      ...(key.value.trim() && { key: key.value.trim() }),
      ...(mode.value && { mode: mode.value }),
      ...(delivery.value && { delivery: delivery.value }),
      ...(contract.value && { contractVersion: Number(contract.value) }),
      ...(edition.value && { contentVersion: Number(edition.value) }),
      ...(sender.value.trim() && { senderProfile: sender.value.trim() }),
    };
  }
  async function load() {
    describeFilters();
    markPending();
    const l = +new Date(start.value + "Z"),
      r = +new Date(end.value + "Z");
    if (!(r > l && r - l <= 32 * 86400000))
      return notice(
        t(
          "Geçerli, en fazla 32 günlük bir aralık seçin.",
          "Choose a valid range of up to 32 days.",
        ),
        true,
      );
    if (!validFilters()) return;
    const q = reportQuery(l, r);
    if (!contract.reportValidity() || !edition.reportValidity() || !ui.leave())
      return;
    return refresh(q, false);
  }
  async function refresh(q, pending) {
    const previous = document.activeElement;
    root.inert = true;
    let data;
    try {
      data = await command("usage", q);
      if (!pending)
        memory.usage = Object.fromEntries(
          Object.entries(selections).map(([name, field]) => [
            name,
            field.value,
          ]),
        );
    } finally {
      root.inert = false;
      if (root.contains(previous)) previous.focus({ preventScroll: true });
    }
    changed.hidden = !pending;
    ui.setDirty(false);

    const { actions, money, date, metrics } = summary(
      data,
      q,
      Date.parse(q.start),
      Date.parse(q.end),
    );
    renderBreakdown(data, q, money, date, actions, metrics);
    if (pending) markPending();
    if (previous && !previous.isConnected) {
      const target = body.querySelector("h2") ?? body;
      target.tabIndex = -1;
      target.focus();
    }
    jump.replaceChildren();
    function shortcut(title, target) {
      target.tabIndex = -1;
      jump.append(
        button(title, () => {
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "start" });
        }),
      );
    }
    if (data.health)
      shortcut(t("Sağlık ve bağlantılar", "Health and activity"), overview);
    if (user.role === "admin" && user.messaging) {
      // A committed quota change always refreshes the last applied report.
      // Unapplied filters may be incomplete and must not hide the new revision.
      body.append(
        quotaForm(ui, data, () => refresh(q, !changed.hidden), q.zone),
      );
      shortcut(t("Kota kuralları", "Quota rules"), body.lastElementChild);
    }
  }
  function healthCard(h, date, asOf) {
    const ratio = (n) =>
      h.sent
        ? new Intl.NumberFormat(t("tr", "en"), {
            style: "percent",
            maximumFractionDigits: 2,
          }).format(n / h.sent)
        : "—";
    const stamp = (v) => (v ? date(v) : "—");
    const delay = (v) => (v === null ? "—" : fmt.format(v) + t(" sn", " s"));
    const row = (values) =>
      box(
        "hc-stats hc-health",
        ...values.map(([tr, en, v]) =>
          box("hc-stat", el("span", t(tr, en)), el("strong", String(v))),
        ),
      );
    return box(
      "card stack",
      box(
        "row",
        el("h2", t("Uygulama sağlığı", "Application health")),
        el("small", date(asOf)),
      ),
      el(
        "small",
        t(
          "Tüm uygulama · Rapor filtrelerinden bağımsız · Son 24 saatte kabul edilen alıcı sayısı",
          "Whole application · Independent of filters · Recipients admitted in the last 24 hours",
        ) +
          " · " +
          number(h.admitted),
      ),
      row([
        ["Gönderim", "Sent", h.sent],
        ["Teslim", "Delivered", h.delivered],
        ["Başarısız", "Failed", h.failed],
        ["Teslim oranı", "Delivery rate", ratio(h.delivered)],
        ["Ret oranı", "Bounce rate", ratio(h.bounced)],
        ["Şikâyet oranı", "Complaint rate", ratio(h.complained)],
        ["Ort. gönderim", "Mean time to send", delay(h.dispatch_seconds)],
        ["Ort. teslim", "Mean time to delivery", delay(h.delivery_seconds)],
      ]),
      el("h3", t("Güncel kuyruk ve bağlantılar", "Current queue and activity")),
      row([
        ["Bekleyen", "Pending", h.pending],
        ["Planlı", "Scheduled", h.scheduled],
        ["İptal bekliyor", "Cancellation pending", h.cancelling],
        ["Belirsiz", "Unknown", h.uncertain],
        ["En eski vade", "Oldest due", stamp(h.oldest)],
        ["Son gönderim", "Last sent", stamp(h.last_sent)],
        ["API erişimi", "API activity", stamp(h.api)],
        ["Olay okuma", "Feed read", stamp(h.feed)],
      ]),
      el(
        "small",
        t(
          "Süreler ilk planlanan andan itibaren ölçülür. Gönderim zamanı, ücretlendirilen denemenin başlangıcıdır. Oranlar gönderilen alıcı sayısına göredir. API ve olay erişimi örneklenir. Çizgi, ölçüm olmadığını gösterir.",
          "Times start at the initial due date. Send time is the start of the charged attempt. Rates use sent recipients. API and feed activity are sampled. A dash means no measurement.",
        ),
      ),
    );
  }
  function summary(data, q, l, r) {
    const money = data.total.debit !== undefined;
    const metrics = Object.keys(names).filter(
      (k) =>
        (money || !["debit", "held"].includes(k)) &&
        (q.basis !== "activity" ||
          !["pending", "stopped", "failed", "suppressed"].includes(k)),
    );
    const breakdown = el("details", undefined, "card");
    breakdown.append(
      el(
        "summary",
        money
          ? t("Diğer ölçüler ve tutarlar", "More metrics and cost")
          : t("Diğer ölçüler", "More metrics"),
      ),
      box(
        "hc-stats",
        ...metrics
          .slice(4)
          .map((m) =>
            box(
              "hc-stat",
              el("span", names[m]),
              el("strong", number(data.total[m])),
            ),
          ),
      ),
    );
    const cards = box(
      "hc-stats",
      ...metrics
        .slice(0, 4)
        .map((m) =>
          box(
            "hc-stat",
            el("span", names[m]),
            el("strong", number(data.total[m])),
          ),
        ),
    );
    const stamp = new Intl.DateTimeFormat(t("tr-TR", "en-GB"), {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "shortOffset",
      timeZone: q.zone,
    });
    const date = (x) => stamp.format(new Date(x));
    const sample =
      t("Son güncelleme", "Updated") + " · " + date(data.asOf) + " · " + q.zone;
    const actions = box(
      "row",
      el("h2", Array.from(basis.options).find((x) => x.value === q.basis).text),
      el("small", sample),
    );
    overview.hidden = !data.health;
    overview.replaceChildren(
      ...(data.health ? [healthCard(data.health, date, data.asOf)] : []),
    );
    body.replaceChildren(
      actions,
      el("p", date(q.start) + " → " + date(q.end) + " · " + q.zone, "caption"),
      cards,
      breakdown,
      el(
        "p",
        t(
          "Sağlayıcı yolunda gönderim kabulü ve alıcı sunucusuna teslim ayrı sayılır. Sentetik sonuçlar gerçek teslimatı kanıtlamaz.",
          "Provider acceptance and receiving-server delivery are counted separately. Synthetic results cannot confirm real delivery.",
        ) +
          (money
            ? t(
                " 1.000.000 µUSD, 1 ABD dolarıdır.",
                " Amounts are millionths of a US dollar.",
              )
            : ""),
        "hint",
      ),
    );
    if (data.partial)
      body.append(
        el(
          "p",
          +new Date(data.earliest) > l
            ? t(
                "Kısmi rapor. Ayrıntıların korunduğu ilk an (UTC) · ",
                "Partial report. Detail retained from (UTC) · ",
              ) + data.earliest
            : t(
                "Kısmi rapor. Aralığı veya filtreleri daraltın.",
                "Partial report. Narrow the dates or filters.",
              ),
          "attention",
        ),
      );
    if (r > +new Date(data.asOf))
      body.append(
        el(
          "small",
          t("Son dönem devam ediyor.", "The last period is still open."),
        ),
      );
    return { actions, money, date, metrics };
  }
  function renderBreakdown(data, q, money, date, actions, metrics) {
    const cols = [
      "admitted",
      "sent",
      "delivered",
      "attempts",
      ...(q.basis === "admitted" ? ["failed"] : []),
      ...(money ? ["debit"] : []),
    ];
    const row = (x) => cols.map((k) => number(x[k]));
    const headers = cols.map((k) => names[k]);
    if (data.comparison)
      body.append(
        table(
          t("Uygulamalar", "Applications"),
          [data, ...data.comparison].map((x) => [
            x.scope +
              " · " +
              date(x.asOf) +
              (x.partial ? t(" · Kısmi", " · Partial") : ""),
            ...row(x.total),
          ]),
          [t("Kapsam", "Scope"), ...headers],
        ),
      );
    const rows = data.items.map((x) => {
      const family =
        x.mode === "direct"
          ? [
              direct,
              x.notification ?? t("Tür belirtilmedi", "Unclassified"),
              x.variant && "v" + x.variant,
            ]
              .filter(Boolean)
              .join(" · ")
          : (x.family ?? t("Eski kayıt", "Legacy record"));
      const title = [
        family,
        [x.contract, x.content].filter(Boolean).join("/"),
        x.sender,
        x.locale ?? t("Dil belirtilmedi", "Locale unspecified"),
      ]
        .filter(Boolean)
        .join(" · ");
      return [
        () =>
          x.mode === "direct" && !x.notification
            ? el("span", title)
            : button(title, () => {
                mode.value = x.mode;
                syncMode();
                category.value = x.notification ?? "";
                variant.value = x.variant ?? "";
                locale.value = x.locale ?? "";
                key.value = x.family ?? "";
                sender.value = x.sender ?? "";
                contract.value = x.contract ?? "";
                edition.value = x.content ?? "";
                extra.open = true;
                return load();
              }),
        ...row(x),
      ];
    });
    if (!rows.length)
      body.append(
        el(
          "p",
          t(
            "Bu aralıkta eşleşen kullanım yok.",
            "No usage matches these filters.",
          ),
          "card",
        ),
      );
    else {
      body.append(
        table(
          editor
            ? t("Şablonlar", "Templates")
            : t("İçerik ve gönderen", "Content and sender"),
          rows,
          [
            editor
              ? t("Aile · sözleşme/içerik", "Family · contract/content")
              : t(
                  "Şablon veya tür · sürüm · profil · dil",
                  "Template or type · version · profile · locale",
                ),
            ...headers,
          ],
        ),
      );
      appendTimeline(data, q, date, row, headers);
      if (!editor && !data.partial) appendExport(data, q, metrics, actions);
    }
  }
  function appendTimeline(data, q, date, row, headers) {
    const chart = box(
      "card stack",
      el(
        "h2",
        q.basis === "admitted"
          ? t("Kabul dönemine göre gönderim", "Sends by admission period")
          : t("Gönderim dağılımı", "Sends by period"),
      ),
      el(
        "small",
        t("Hareket bulunan dönemler", "Periods with activity") + " · " + q.zone,
      ),
    );
    const peak = Math.max(1, ...data.series.map((s) => s.sent));
    if (data.series.length > 0 && data.series.length <= 32) {
      for (const s of data.series) {
        const bar = el("meter");
        bar.max = peak;
        bar.value = s.sent;
        bar.setAttribute("aria-label", date(s.bucket) + " · " + names.sent);
        chart.append(
          box(
            "row",
            el("small", date(s.bucket)),
            bar,
            el("strong", number(s.sent)),
          ),
        );
      }
      body.append(chart);
    } else if (data.series.length > 32) {
      body.append(
        el(
          "p",
          t(
            "32 dönemden uzun aralıklar aşağıdaki tabloda gösterilir.",
            "Ranges over 32 periods are shown in the table below.",
          ),
        ),
      );
    }
    const timeline = el("details", undefined, "card");
    timeline.append(
      el("summary", t("Dönemlere göre dağılım", "Time series")),
      table(
        q.zone,
        data.series.map((x) => [date(x.bucket) + " · " + x.bucket, ...row(x)]),
        [t("Dönem başlangıcı", "Bucket start"), ...headers],
      ),
    );
    body.append(timeline);
  }
  function appendExport(data, q, metrics, actions) {
    const download = button(t("CSV indir", "Download CSV"), async () => {
      const current = await command("usage", {
        ...q,
        compare: false,
        export: true,
      });
      if (!download.isConnected || !changed.hidden) return;
      if (
        current.partial ||
        data.partial ||
        current.revision !== data.revision ||
        JSON.stringify(current.total) !== JSON.stringify(data.total) ||
        JSON.stringify(current.series) !== JSON.stringify(data.series) ||
        JSON.stringify(current.items) !== JSON.stringify(data.items)
      )
        return notice(
          t(
            "Veri değişti. Önce raporu yenileyin.",
            "Data changed. Refresh the report first.",
          ),
          true,
        );
      csv(
        current.items.map((x) => ({
          scope: current.scope,
          start: q.start,
          end: q.end,
          basis: q.basis,
          interval: q.interval,
          asOf: current.asOf,
          revision: current.revision,
          filters: JSON.stringify({ ...q, compare: false }),
          totals: JSON.stringify(current.total),
          zone: q.zone,
          mode: x.mode,
          notification: x.notification,
          variant: x.variant,
          family: x.family,
          contract: x.contract,
          content: x.content,
          sender: x.sender,
          locale: x.locale,
          ...Object.fromEntries(metrics.map((m) => [m, x[m]])),
        })),
      );
    });
    download.dataset.download = "";
    actions.append(download);
  }
  await load();
  return root;
}
function quotaForm(ui, data, load, zone) {
  const { t, box, button, el, select, command, notice, confirmChange } = ui;
  const rules = data.rules.map(
    ({ used, reached, active, incomplete, ...rule }) => rule,
  );
  const root = box(
    "card stack",
    el("h2", t("Kullanım kuralları", "Usage rules")),
    el(
      "p",
      rules.length
        ? t("Kayıtlı kurallar · sürüm ", "Rules · revision ") + data.revision
        : t("Kota yok · Kullanım izleniyor", "No quota · Usage monitored"),
    ),
    el(
      "small",
      t(
        "Ortak altyapı ve sağlayıcı kapasitesi ayrıca uygulanır.",
        "Shared infrastructure and provider capacity still apply.",
      ),
    ),
  );
  async function change(next, info) {
    const decision = await confirmChange(
      t("Kuralları güncelle", "Update rules"),
      info,
    );
    if (!decision) return;
    await command("quota", {
      ...decision,
      revision: data.revision,
      rules: next,
    });
    ui.setDirty(false);
    await load();
    notice(t("Kurallar güncellendi.", "Rules updated."));
  }
  const measures = [
    ["accepted", t("Alıcı kabulü", "Admissions")],
    ["sent", t("Sağlayıcı kabulü", "Provider acceptances")],
    ["micros", t("Maliyet · µUSD", "Cost · µUSD")],
  ];
  const modes = [
    ["warn", t("Yalnız panelde göster", "Dashboard indicator only")],
    ["enforce", t("Sınır uygula", "Enforce")],
  ];
  const lookup = (x, id) => x.find(([k]) => k === id)?.[1];
  const preview = box("stack");
  preview.setAttribute("aria-live", "polite");
  function fields(name, node) {
    const l = el("label", name);
    l.append(node);
    return l;
  }
  const input = makeInput(el);
  const form = el("form", undefined, "hc-fields"),
    id = input("text", ""),
    limit = input("number", ""),
    measure = select(measures, t("Ölçü", "Measure")),
    mode = select(modes, t("Etki", "Effect")),
    key = input("text", ""),
    notification = input("text"),
    version = input("text"),
    profile = input("text", ""),
    period = select(
      [
        ["day", t("Takvim günü", "Day")],
        ["week", t("Hafta", "Week")],
        ["month", t("Ay", "Month")],
        ["rolling", t("Kayan süre", "Rolling")],
      ],
      t("Pencere", "Window"),
    ),
    ruleZone = input("text", zone),
    seconds = input("number", "3600"),
    scope = select(
      [
        ["all", t("Tüm uygulama", "Application")],
        ["direct", t("Şablonsuz", "Direct")],
        ["classified", t("Bildirim türü", "Notification type")],
        ["template", t("Şablon", "Template")],
      ],
      t("Kapsam", "Scope"),
    );
  for (const x of [limit, seconds]) {
    x.required = true;
    x.min = "1";
    x.step = "1";
  }
  id.required = true;
  id.pattern = String.raw`[a-z][a-z0-9_\-]{0,63}`;
  id.placeholder = "daily";
  ruleZone.dataset.field = "ruleZone";
  for (const [name, control] of Object.entries({
    id,
    limit,
    measure,
    mode,
    key,
    notification,
    version,
    senderProfile: profile,
    seconds,
    period,
  })) {
    control.dataset.field = "rule-" + name;
  }
  notification.pattern = key.pattern = profile.pattern = id.pattern;
  version.pattern = "[1-9][0-9]{0,8}";
  seconds.max = "2592000";
  limit.max = String(Number.MAX_SAFE_INTEGER);
  let editing;
  let generation = 0;
  const advanced = el("textarea");
  advanced.rows = 3;
  advanced.value = "{}";
  const advancedPanel = el("details");
  advancedPanel.append(
    el(
      "summary",
      t("Sürüm, kişi ve saat koşulları", "Version, recipient and hours"),
    ),
    el(
      "p",
      '{"recipient":true,"hours":{"from":8,"until":18,"zone":"UTC"}}',
      "mono",
    ),
    fields(t("Ek koşullar · JSON", "Conditions · JSON"), advanced),
  );
  function sync() {
    notification.required = scope.value === "classified";
    for (const x of [notification, version])
      x.closest("label").hidden = x.disabled = !notification.required;
    key.closest("label").hidden = scope.value !== "template";
    key.required = scope.value === "template";
    key.disabled = !key.required;
    ruleZone.required = period.value !== "rolling";
    ruleZone.disabled = !ruleZone.required;
    ++generation;
    seconds.closest("label").hidden = period.value !== "rolling";
    seconds.disabled = period.value !== "rolling";
    ruleZone.closest("label").hidden = period.value === "rolling";
    preview.replaceChildren();
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    create.querySelector("button[data-simulate]")?.click();
  };
  form.append(
    fields(t("Kural adı", "Rule ID"), id),
    fields(t("Kapsam", "Scope"), scope),
    fields(t("Bildirim türü anahtarı", "Notification key"), notification),
    fields(
      t("Tür sürümü · boşsa tümü", "Type version · blank for all"),
      version,
    ),
    fields(t("Şablon anahtarı", "Template key"), key),
    fields(t("Ölçü", "Measure"), measure),
    fields(t("Pencere", "Window"), period),
    fields(t("Kural saat dilimi", "Rule time zone"), ruleZone),
    fields(t("Saniye", "Seconds"), seconds),
    fields(t("Eşik", "Threshold"), limit),
    fields(t("Etki", "Effect"), mode),
    fields(
      t("Gönderen profili · isteğe bağlı", "Sender profile · optional"),
      profile,
    ),
  );
  function changedRule() {
    ui.setDirty(true);
    sync();
  }
  form.oninput = changedRule;
  advanced.oninput = changedRule;
  sync();
  function readRule() {
    let extra;
    try {
      extra = JSON.parse(advanced.value);
      if (
        !extra ||
        Array.isArray(extra) ||
        typeof extra !== "object" ||
        Object.keys(extra).some(
          (k) =>
            ![
              "start",
              "end",
              "class",
              "recipient",
              "hours",
              "contractVersion",
              "contentVersion",
            ].includes(k),
        )
      )
        throw new Error("Unsupported rule conditions");
    } catch {
      notice(t("Ek koşullar geçersiz.", "Invalid conditions."), true);
      return;
    }
    const directFilter = scope.value === "direct" ? { direct: true } : {};
    const modeFilter =
      scope.value === "classified"
        ? {
            direct: true,
            classification: {
              key: notification.value,
              ...(version.value && { version: version.value }),
            },
          }
        : directFilter;
    return {
      ...extra,
      id: id.value,
      limit: Number(limit.value),
      mode: mode.value,
      measure: measure.value,
      period:
        period.value === "rolling"
          ? { seconds: Number(seconds.value) }
          : { calendar: period.value, zone: ruleZone.value.trim() },
      ...(scope.value === "template" ? { key: key.value } : modeFilter),
      ...(profile.value && { senderProfile: profile.value }),
    };
  }
  function usageState(found) {
    if (found.incomplete) return t("Eksik geçmiş", "Incomplete history");
    if (!found.active) return t("Etkin değil", "Inactive");
    return found.reached
      ? t("Eşiğe ulaşıldı", "Threshold reached")
      : t("Eşik altında", "Below threshold");
  }
  const create = el("details");
  create.append(
    el("summary", t("Kural ekle veya düzenle", "Add or edit rule")),
    form,
    advancedPanel,
    button(t("Güncel kullanımı hesapla", "Check current usage"), async () => {
      if (!form.reportValidity()) return;
      if (!editing && rules.some((r) => r.id === id.value)) {
        return notice(
          t(
            "Kural adı kullanımda. Mevcut kural için Düzenle’yi seçin.",
            "This rule ID is in use. Select Edit on the existing rule.",
          ),
          true,
        );
      }
      const submitted = generation;
      const rule = readRule();
      if (!rule) return;
      const index = rules.findIndex((r) => r.id === rule.id);
      const next =
        index < 0
          ? [...rules, rule]
          : rules.map((r, i) => (i === index ? rule : r));
      if (period.value !== "rolling")
        try {
          new Intl.DateTimeFormat("en", { timeZone: ruleZone.value.trim() });
        } catch {
          return ui.invalidField(
            ruleZone,
            t("Saat dilimini kontrol edin.", "Check the time zone."),
          );
        }
      const trial = await command("simulate", { rules: next });
      if (submitted !== generation) return;
      if (trial.revision !== data.revision)
        return notice(
          t(
            "Yeni sürüm var. Raporu yenileyin.",
            "Revision changed. Refresh first.",
          ),
          true,
        );
      const found = trial.rules.find((r) => r.id === rule.id);
      if (!found)
        return notice(t("Kural doğrulanamadı.", "Rule unavailable."), true);
      const info =
        rule.id +
        " · " +
        found.used +
        " / " +
        rule.limit +
        " · " +
        usageState(found) +
        " · " +
        lookup(modes, rule.mode) +
        " · " +
        lookup(measures, rule.measure) +
        " · " +
        JSON.stringify(rule);
      preview.replaceChildren(
        el("strong", info),
        el(
          "p",
          t(
            "Kabul sınırı yeni isteği reddeder. Gönderim veya maliyet sınırı bekletir. Uyarı gönderimi durdurmaz.",
            "Admission limits reject new requests. Send or cost limits hold queued mail. Warnings never stop sends.",
          ),
        ),
        button(
          index < 0
            ? t("Kuralı ekle", "Add rule")
            : t("Kuralı değiştir", "Update rule"),
          () => change(next, info),
          "primary",
        ),
      );
    }),
    preview,
    button(t("Formu temizle", "Reset form"), () => {
      if (!ui.leave()) return;
      ui.setDirty(false);
      editing = false;
      id.readOnly = false;
      form.reset();
      ruleZone.value = zone;
      seconds.value = 3600;
      advanced.value = "{}";
      advancedPanel.open = false;
      sync();
      id.focus();
    }),
  );
  const simulateButton = [...create.children].find(
    (x) => x.tagName === "BUTTON",
  );
  if (simulateButton) simulateButton.dataset.simulate = "";
  for (const rule of data.rules) appendRule(rule);
  function appendRule(r) {
    const edition = r.contentVersion ? "/" + r.contentVersion : "";
    const line = box(
      "row",
      el("strong", r.id + " · " + r.used + " / " + r.limit),
      el("span", lookup(measures, r.measure) + " · " + lookup(modes, r.mode)),
      el(
        "span",
        r.key ?? (r.direct ? t("Şablonsuz", "Direct") : t("Tümü", "All")),
      ),
    );
    line.append(
      el(
        "small",
        [
          r.period.calendar
            ? [
                Array.from(period.options).find(
                  (x) => x.value === r.period.calendar,
                )?.text,
                r.period.zone,
              ].join(" · ")
            : r.period.seconds + t(" saniye", " seconds"),
          r.senderProfile,
          r.classification?.key,
          r.classification?.version && "v" + r.classification.version,
          r.recipient ? t("Alıcı başına", "Per recipient") : null,
          r.start,
          r.end,
          r.hours
            ? r.hours.from + "–" + r.hours.until + " · " + r.hours.zone
            : null,
          r.class,
          r.contractVersion ? "v" + r.contractVersion + edition : null,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    if (r.incomplete)
      line.append(
        el(
          "strong",
          t(
            "Eksik geçmiş · uygulanan kural gönderimi durdurabilir",
            "Incomplete history · enforcement can stop delivery",
          ),
          "attention",
        ),
      );
    if (!r.active) line.append(el("strong", t("Etkin değil", "Inactive")));
    else if (r.reached)
      line.append(
        el("strong", t("Eşiğe ulaşıldı", "Threshold reached"), "attention"),
      );
    if (!ui.readonly)
      line.append(
        button(t("Düzenle", "Edit"), () => {
          const {
            id: i,
            measure: m,
            limit: l,
            period: p,
            mode: u,
            classification: c,
            senderProfile: s,
            key: k,
            direct: d,
            used,
            reached,
            active,
            incomplete,
            ...extra
          } = r;
          if (!ui.leave()) return;
          ui.setDirty(false);
          editing = true;
          id.readOnly = true;
          id.value = i;
          measure.value = m;
          limit.value = l;
          period.value = p.calendar ?? "rolling";
          ruleZone.value = p.zone ?? zone;
          seconds.value = p.seconds ?? 3600;
          mode.value = u;
          profile.value = s ?? "";
          const fallbackScope = d ? "direct" : "all";
          const baseScope = k ? "template" : fallbackScope;
          scope.value = c ? "classified" : baseScope;
          notification.value = c?.key ?? "";
          version.value = c?.version ?? "";
          key.value = k ?? "";
          advanced.value = JSON.stringify(extra);
          advancedPanel.open = Object.keys(extra).length > 0;
          create.open = true;
          sync();
          id.focus();
        }),
        button(
          t("Kaldır", "Remove"),
          () =>
            ui.leave() &&
            change(
              rules.filter((x) => x.id !== r.id),
              r.id + " · " + t("Kuralı kaldır", "Remove rule"),
            ),
        ),
      );
    root.append(line);
  }
  if (!ui.readonly) root.append(create);
  if (data.history.length) {
    const history = el("details");
    history.append(el("summary", t("Son kararlar", "Recent decisions")));
    for (const h of data.history)
      history.append(
        el("p", h.revision + " · " + h.recorded + " · " + h.actor, "mono"),
        el("pre", JSON.stringify(h.rules, null, 2)),
      );
    root.append(history);
  }
  return root;
}
