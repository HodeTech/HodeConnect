// Only administrator scopes have delivery numbers. Other grants are switch links.
const totals = (rows) =>
  rows.reduce(
    (sum, row) => {
      for (const key of Object.keys(sum)) sum[key] += row[key];
      return sum;
    },
    { total: 0, delivered: 0, pending: 0, attention: 0 },
  );

export async function dashboard(ui, user, navigate) {
  const { box, button, el, t, select, command, applicationList } = ui;
  const nf = new Intl.NumberFormat(t("tr-TR", "en-US"));
  const num = (n) => nf.format(n);
  const utc = (value) =>
    value ? value.slice(0, 16).replace("T", " ") + " UTC" : "—";
  const labels = [
    t("Kabul edilen", "Admitted"),
    t("Teslim edildi", "Delivered"),
    t("Bekleyen", "In progress"),
    t("İncelenecek", "Needs review"),
  ];
  const root = box("stack dashboard");
  const period = select(
    [
      [1, t("Bugün", "Today")],
      [7, t("Son 7 gün", "Last 7 days")],
      [30, t("Son 30 gün", "Last 30 days")],
    ],
    t("Özet dönemi", "Overview period"),
    () => load(),
  );
  period.value = String(ui.sessionView.days ?? 7);
  const updated = el("small");
  const search = el("input");
  search.type = "search";
  search.placeholder = t(
    "Uygulama, proje veya ortam ara",
    "Find an app, project or environment",
  );
  search.setAttribute("aria-label", search.placeholder);
  const filter = select(
    [
      ["all", t("Tüm uygulamalar", "All applications")],
      ["attention", t("İnceleme gerekenler", "Needs review")],
      ["busy", t("Trafiği olanlar", "With traffic")],
      ["empty", t("Trafiği olmayanlar", "No traffic")],
    ],
    t("Uygulama filtresi", "Application filter"),
  );
  const output = box("stack");
  const announcement = el("p", "", "dashboard-announcement");
  announcement.setAttribute("role", "status");
  root.append(
    box(
      "overview-head",
      box("stack", el("h1", t("Genel görünüm", "Dashboard")), updated),
      box(
        "tools",
        period,
        button(t("Yenile", "Refresh"), () => load()),
      ),
    ),
    announcement,
    output,
  );
  const review = t(
    "Başarısız, belirsiz, gecikmiş, geri dönen, şikâyet alınan veya süresi dolan iletiler.",
    "Failed, unknown, delayed, bounced, complained or expired messages.",
  );
  function chart(data, rows, sum) {
    const daily = new Map();
    for (
      let time = Date.parse(data.start);
      time <= Date.parse(data.end);
      time += 86400000
    )
      daily.set(new Date(time).toISOString().slice(0, 10), []);
    for (const row of rows)
      for (const day of row.daily) daily.get(day.day)?.push(day);
    const series = Array.from(daily, ([day, items]) => ({
      day,
      ...totals(items),
    }));
    const max = Math.max(1, ...series.map((x) => x.total));
    const graph = box("daily-bars");
    const readout = el("small");
    readout.setAttribute("role", "status");
    function inspect(d) {
      readout.textContent =
        d.day +
        "   ·   " +
        labels[0] +
        " " +
        num(d.total) +
        "   /   " +
        labels[1] +
        " " +
        num(d.delivered);
    }
    for (const d of series) {
      const b = button("", () => inspect(d));
      b.setAttribute(
        "aria-label",
        d.day +
          " · " +
          labels[0] +
          " " +
          num(d.total) +
          " · " +
          labels[1] +
          " " +
          num(d.delivered),
      );
      b.onfocus = b.onmouseenter = () => inspect(d);
      const bar = el("span");
      bar.style.height = (d.total / max) * 100 + "%";
      const fill = el("span");
      fill.style.height = (d.total ? (d.delivered / d.total) * 100 : 0) + "%";
      bar.append(fill);
      b.append(bar);
      graph.append(b);
    }
    if (series.length) inspect(series.at(-1));
    const key = box(
      "tools",
      el("small", labels[0], "legend admitted"),
      el("small", labels[1], "legend delivered"),
    );
    const trend = box(
      "card",
      box("overview-head", el("h2", t("Günlük trafik", "Daily traffic")), key),
      graph,
      box(
        "overview-head",
        el("small", series[0].day),
        el("small", series.at(-1).day),
      ),
      readout,
    );
    const mix = box(
      "card mix",
      el("h2", t("Teslimat durumu", "Delivery status")),
    );
    const values = [
      sum.delivered,
      sum.pending,
      sum.attention,
      sum.total - sum.delivered - sum.pending - sum.attention,
    ];
    const meter = box("distribution");
    meter.setAttribute("aria-hidden", "true");
    mix.append(meter);
    values.forEach((v, i) => {
      const part = el("span");
      part.style.width = (v / sum.total) * 100 + "%";
      meter.append(part);
      mix.append(
        box(
          "overview-head",
          el("span", labels[i + 1] ?? t("Diğer", "Other"), "legend tone-" + i),
          el("b", num(v)),
        ),
      );
    });
    return box("overview-visual", trend, mix);
  }
  function unavailableLabel(entry) {
    if (entry?.status === "management")
      return t(
        "Yönetim ortamı · Gönderim kapalı",
        "Management · Sending disabled",
      );
    return entry
      ? t("Özet alınamadı", "Summary unavailable")
      : t(
          "Özet için yönetici rolü gerekir.",
          "Administrator role required for metrics.",
        );
  }
  function describe(row, byScope, stats) {
    const scope = row.dataset.scope;
    const entry = byScope.get(scope);
    const detail = box("fleet-detail");
    if (entry?.daily) {
      const restricted = {
        stopped: t("Erişim durduruldu", "Access stopped"),
        disabled: t("Kapalı", "Disabled"),
        paused: t("Duraklatıldı", "Paused"),
      }[entry.restriction];
      if (restricted)
        row
          .querySelector(".name")
          .append(el("span", restricted, "pill review"));
      const activity = totals(entry.daily);
      const sum = totals(
        entry.daily.filter((d) => d.synthetic === entry.synthetic),
      );
      stats.set(scope, sum);
      if (activity.total !== sum.total)
        detail.append(
          el(
            "small",
            t(
              "Yalnız güncel rota türü gösteriliyor.",
              "Only current route type shown.",
            ),
          ),
        );
      const fact = (name, v) =>
        box("fleet-fact", el("small", name), el("b", num(v)));
      detail.append(
        fact(labels[0], sum.total),
        fact(labels[1], sum.delivered),
        fact(labels[2], sum.pending),
        fact(labels[3], sum.attention),
      );
      if (sum.attention) detail.lastElementChild.classList.add("review-needed");
      const more = el("details");
      more.append(
        el(
          "summary",
          (entry.synthetic
            ? t("Sentetik", "Synthetic")
            : t("Sağlayıcı", "Provider")) +
            " · " +
            entry.profiles +
            t(" profil", entry.profiles === 1 ? " profile" : " profiles"),
        ),
        el(
          "p",
          t("Son API isteği · ", "Last API request · ") + utc(entry.lastApi),
        ),
        el(
          "p",
          t("Son olay okuma · ", "Last feed read · ") + utc(entry.lastFeed),
        ),
      );
      detail.append(more);
    } else detail.append(el("small", unavailableLabel(entry)));
    row.append(detail);
    if (scope === user.scope)
      row.append(
        button(
          t("Uygulamayı yönet", "Manage app"),
          () => navigate("controls", true),
          "primary",
        ),
      );
  }
  function entries(apps) {
    const list = applicationList();
    if (user.management)
      for (const row of list.querySelectorAll(".application-choice"))
        if (row.dataset.scope === user.scope) row.remove();
    list.classList.add("fleet");
    const items = [...list.querySelectorAll(".application-choice")];
    const count = el("small");
    count.setAttribute("role", "status");
    const empty = box(
      "empty",
      el("p", t("Bu filtreye uyan uygulama yok.", "No applications match.")),
      button(t("Filtreleri temizle", "Clear filters"), () => {
        search.value = "";
        filter.value = "all";
        apply();
        search.focus();
      }),
    );
    list.firstChild.after(box("fleet-tools", search, filter, count));
    const byScope = new Map(apps.map((a) => [a.scope, a]));
    const stats = new Map();
    for (const row of items) {
      describe(row, byScope, stats);
    }
    list.append(empty);
    function apply() {
      const needle = search.value.trim().toLowerCase();
      let shown = 0;
      for (const item of items) {
        const data = stats.get(item.dataset.scope);
        const match = {
          all: true,
          busy: data?.total > 0,
          empty: data?.total === 0,
          attention: data?.attention > 0,
        }[filter.value];
        item.hidden =
          !match || !item.dataset.scope.toLowerCase().includes(needle);
        if (!item.hidden) shown++;
      }
      empty.hidden = shown > 0;
      count.textContent = shown + " / " + items.length;
    }
    search.oninput = filter.onchange = apply;
    apply();
    return list;
  }
  function summary(data, rows, synthetic) {
    const sum = totals(rows.flatMap((a) => a.daily));
    output.append(
      el(
        "small",
        synthetic
          ? t(
              "Sentetik trafik · Gerçek e-posta gönderilmez",
              "Synthetic traffic · No real email sent",
            )
          : t("Sağlayıcı trafiği", "Provider traffic"),
      ),
    );
    const headline = [
      [t("Özeti alınan uygulama", "Reporting apps"), rows.length],
      [labels[0], sum.total],
      [labels[1], sum.delivered],
      [labels[3], sum.attention],
    ];
    output.append(
      box(
        "overview-metrics",
        ...headline.map(([name, value]) =>
          box("card", el("small", name), el("b", num(value))),
        ),
      ),
    );
    if (sum.total)
      output.append(
        chart(data, rows, sum),
        el(
          "small",
          t(
            "Her alıcı ayrı sayılır. İnceleme kapsamı · ",
            "Each recipient counts separately. Review group · ",
          ) + review,
        ),
      );
    else
      output.append(
        el(
          "p",
          t(
            "Bu dönemde kayıt yok. Dönemi genişletin veya bir uygulama seçin.",
            "No records in this period. Widen the period or select an application.",
          ),
          "guide",
        ),
      );
  }
  let requestStarted;
  let expiry;
  async function load() {
    const focused = document.activeElement === period;
    period.disabled = true;
    try {
      await refresh();
    } finally {
      period.value = String(ui.sessionView.days ?? 7);
      period.disabled = false;
      if (focused && document.activeElement === document.body) period.focus();
    }
  }
  async function refresh() {
    const days = Number(period.value);
    let data;
    try {
      requestStarted = performance.now();
      data = await command("overview", { days });
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      updated.textContent = "";
      clearTimeout(expiry);
      output.replaceChildren(
        el(
          "p",
          t(
            "Özet alınamadı. Uygulama seçebilir veya tekrar deneyebilirsiniz.",
            "Summary unavailable. Select an application or retry.",
          ),
          "attention",
        ),
        applicationList(),
      );
      output.firstChild.setAttribute("role", "alert");
      if (user.management) output.prepend(platform(undefined, false));
      return;
    }
    ui.sessionView.days = days;
    updated.textContent =
      data.start.slice(0, 10) +
      " — " +
      utc(data.end) +
      " · " +
      t("Kabul zamanına göre", "By admission time");
    const rows = data.apps.filter((x) => x.daily);

    output.replaceChildren();
    {
      // Count each accessible scope once, even when its historical traffic
      // appears in both delivery groups.
      const count = (kind) =>
        num(rows.filter((row) => row.restriction === kind).length);
      output.append(
        box(
          "card",
          el(
            "h2",
            t("Yönetebildiğiniz uygulamalar", "Applications you manage"),
          ),
          el(
            "p",
            [
              t("Kısıtlanmamış", "Unrestricted") + " · " + count("none"),
              t("Özeti alınan", "Reporting") + " · " + num(rows.length),
              t("Duraklatıldı", "Paused") + " · " + count("paused"),
              t("Erişim durduruldu", "Access stopped") +
                " · " +
                count("stopped"),
              t("Kapalı", "Disabled") + " · " + count("disabled"),
            ].join("   /   "),
          ),
        ),
      );
    }
    if (data.apps.some((a) => a.status === "unavailable"))
      output.append(
        el(
          "p",
          t(
            "Bazı uygulamaların verileri alınamadı. Toplamlara yalnız yüklenenler dahil.",
            "Some applications are unavailable. Totals only include loaded applications.",
          ),
          "attention",
        ),
      );
    for (const synthetic of [false, true]) {
      const group = rows
        .map((row) => ({
          ...row,
          daily: row.daily.filter((d) => d.synthetic === synthetic),
        }))
        .filter((row) => row.synthetic === synthetic || row.daily.length);
      if (group.length) summary(data, group, synthetic);
    }
    if (user.management) {
      const create = await draftsSummary().catch((error) => {
        if (error.status && error.status < 500) throw error;
        output.append(
          el(
            "p",
            t(
              "Taslaklar alınamadı. Tekrar deneyin.",
              "Drafts unavailable. Retry to refresh.",
            ),
            "attention",
          ),
        );
      });
      clearTimeout(expiry);
      output.prepend(platform(data.platform, !!data.platform, create));
    }
    if (!user.management || user.grants.some((g) => g.scope !== user.scope))
      output.append(entries(data.apps));
  }
  function platformState(verified, expected) {
    if (!verified)
      return t(
        "Güncel durum doğrulanamadı · son gözlem",
        "Status unverified · last observation",
      );
    if (!expected) return t("Bağlı uygulama yok", "No connected applications");
    return (
      t("Bağlı uygulama sayısı · ", "Connected applications · ") + num(expected)
    );
  }
  function instanceState(fresh, s, verified) {
    if (!fresh) return t("Eski ölçüm", "Stale");
    if (!verified || !s.healthy || s.expected !== s.running)
      return t("Kontrol gerekli", "Check required");
    return s.expected ? t("Çalışan", "Running") : t("Boşta", "Idle");
  }
  function platformNote(phase, fresh, verified) {
    const guidance = {
      prepare: t(
        "Ön kontroller sürüyor. Ağ ve kimlik eşlemesini inceleyin.",
        "Preflight in progress. Review network and identity assignments.",
      ),
      close: t(
        "Etkilenen bağlantılar kapatılıyor. Bekleyen işlemleri uzlaştırın.",
        "Closing affected connections. Reconcile pending operations.",
      ),
      install: t(
        "Kapalı kurulum sürüyor. Yeni bir talep oluşturmayın.",
        "Installing with delivery disabled. Do not submit another request.",
      ),
      verify: t(
        "Gönderimsiz bağlantı kontrollerinin sonucunu bekleyin.",
        "Wait for connection checks without delivery.",
      ),
      witness: t(
        "Bağımsız doğrulama bekleniyor. İşlem kimliğiyle takip edin.",
        "Awaiting independent verification. Track by operation ID.",
      ),
      committed: t(
        "Kurulum kaydedildi. Gönderim için ayrı yetki gerekir.",
        "Installation recorded. Sending requires separate approval.",
      ),
    };
    const note = el("p");
    if (!fresh)
      note.textContent = t(
        "Ölçüm güncel değil. Yenileyin veya platform işletmecisine başvurun.",
        "Observation out of date. Refresh or contact the platform operator.",
      );
    else if (!verified && phase === "committed")
      note.textContent = t(
        "Beklenen servisler doğrulanamadı. İşletmeciyle kapsamı ve servis kayıtlarını inceleyin.",
        "Expected services could not be verified. Review scope and service records with the operator.",
      );
    else note.textContent = guidance[phase];
    return note;
  }
  function evidenceTime(value, checked, fresh, ttl) {
    if (!value) return t("Kanıt bekleniyor", "Awaiting evidence");
    const stale = !fresh || checked - Date.parse(value) >= ttl;
    return utc(value) + (stale ? t(" · Eski ölçüm", " · Stale") : "");
  }
  function platform(p, current, create = false) {
    const heading = el("h2", t("Platform sağlığı", "Platform health"));
    const card = box("card platform-health", heading);
    if (!p) {
      announcement.textContent = "";
      card.append(
        el(
          "p",
          p === undefined
            ? t(
                "Platform özeti alınamadı. Yeniden deneyin.",
                "Platform summary unavailable. Retry.",
              )
            : t(
                "Envanter doğrulanamadı. Servis gözlemini kontrol edin.",
                "Inventory unavailable. Check service monitoring.",
              ),
          "attention",
        ),
      );
      return card;
    }
    const oldest = Math.min(
      ...[p.api, p.worker, p.intake].map((s) => Date.parse(s.observed)),
    );
    const checked = Date.parse(p.checkedAt);
    const remaining =
      oldest + 30000 - checked - (performance.now() - requestStarted);
    const fresh = current && remaining > 0 && remaining <= 30000;
    const verified = fresh && p.verified;
    const state =
      fresh && !verified
        ? t("Doğrulama bekleniyor", "Verification pending")
        : platformState(verified, p.api.expected);
    announcement.textContent = state;
    const meta = el(
      "p",
      t("Üretim", "Production") +
        " · " +
        t("İmaj ", "Image ") +
        p.image.slice(0, 12) +
        " · " +
        t("Nesil ", "Generation ") +
        p.generation,
    );
    const callout = el("strong", state, verified ? "" : "attention");
    card.tabIndex = -1;
    card.append(meta, callout);
    card.append(platformNote(p.phase, fresh, verified));
    const grid = box("platform-grid");
    for (const [label, s] of [
      ["REST API", p.api],
      [t("Gönderim işçisi", "Delivery worker"), p.worker],
      [t("Geri bildirim", "Feedback intake"), p.intake],
    ]) {
      grid.append(
        box(
          "platform-metric",
          el("b", label),
          el(
            "span",
            s.running +
              " / " +
              s.expected +
              " · " +
              instanceState(fresh, s, verified),
          ),
          el(
            "small",
            s.observed.slice(0, 19).replace("T", " ") +
              " UTC · " +
              num(Math.floor((checked - Date.parse(s.observed)) / 1000)) +
              t(" sn önce (kontrolde)", "s ago at check"),
          ),
        ),
      );
    }
    card.append(grid);
    const checks = box("platform-grid");
    for (const [label, value, ttl] of [
      [t("Son yedek", "Last backup"), p.backup, 300000],
      [t("Son alarm kontrolü", "Last alert check"), p.alarm, 120000],
      [t("Son sağlayıcı kontrolü", "Last provider check"), p.provider, 300000],
    ]) {
      checks.append(
        box(
          "platform-metric",
          el("b", label),
          el("small", evidenceTime(value, checked, fresh, ttl)),
        ),
      );
    }
    card.append(
      el(
        "small",
        t("Kurulum işlemi", "Installation operation") + " · " + p.operation,
        "mono",
      ),
    );
    card.append(checks);
    if (fresh)
      expiry = setTimeout(() => {
        if (!card.isConnected) return;
        const restoreFocus = card.contains(document.activeElement);
        const stale = platform(p, false);
        card.replaceWith(stale);
        if (restoreFocus) stale.focus({ preventScroll: true });
      }, remaining);
    if (verified && !p.api.expected && create && !user.readonly)
      card.append(
        button(t("İlk uygulamayı hazırla", "Prepare first application"), () =>
          navigate("controls", true),
        ),
      );
    return card;
  }
  async function draftsSummary() {
    const status = await command("applicationStatus");
    const drafts = box(
      "card",
      el(
        "h2",
        t("Kurulum bekleyen uygulamalar", "Applications awaiting setup"),
      ),
      el(
        "p",
        t(
          "Gönderim kapalı. Kurulum taleplerini Uygulamalar bölümünden yönetin.",
          "Sending disabled. Manage setup requests in Applications.",
        ),
      ),
    );
    const count = status.drafts;
    drafts.append(
      el("small", t("Güncel taslak sayısı · ", "Current drafts · ") + count),
    );
    if (!status.create || user.readonly)
      drafts.append(
        el(
          "p",
          t(
            "Yeni kayıt için kurulum yetkisi olan bir yöneticiye başvurun.",
            "Contact an administrator with setup access to create a record.",
          ),
        ),
      );
    for (const x of status.items)
      drafts.append(
        box(
          "overview-head",
          el("b", x.spec.name),
          el("small", x.scope),
          el(
            "span",
            {
              draft: t("Taslak", "Draft"),
              closed: t("Kapalı", "Closed"),
              requested: t("Yayın bekliyor", "Awaiting release"),
              stale: t("Güncelleme gerekli", "Update needed"),
            }[x.phase] ?? x.phase,
            "tag",
          ),
        ),
      );
    if (status.more)
      drafts.append(
        el(
          "p",
          t("İlk 20 kayıt gösteriliyor.", "Showing the first 20 records."),
        ),
      );
    drafts.append(
      button(t("Tüm kayıtları aç", "Open all records"), () =>
        navigate("controls", true),
      ),
    );
    output.append(drafts);
    return status.create;
  }
  await load();
  return root;
}
