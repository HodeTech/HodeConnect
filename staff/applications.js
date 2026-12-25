// All mutations use the existing session, operation receipt and reauthentication flow.
export async function applications(
  ui,
  user,
  controls,
  navigate,
  connection = false,
) {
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
  let status, act;
  const panel = await controls((info, action) => {
    status = info;
    act = action;
  });

  let data;
  try {
    data = await command("applicationStatus");
  } catch (error) {
    if (error.status && error.status < 500) throw error;
    panel.prepend(
      el(
        "p",
        t(
          "Envanter yüklenemedi. Acil durdurma kullanılabilir.",
          "Inventory unavailable. Emergency stop is still available.",
        ),
        "attention",
      ),
    );
    return panel;
  }
  const inv = data.inventory;
  const root = box("stack applications"),
    list = box("stack"),
    detail = box("stack");
  const phases = {
    stale: t(
      "Eski kurulum · yeniden inceleyin",
      "Old installation · review again",
    ),
    draft: t("Taslak", "Draft"),
    closed: t("Kapalı · kurulum bekliyor", "Closed · awaiting setup"),
    requested: t("Yayın bekliyor", "Pending publication"),
  };
  const admin = user.role === "admin" && !user.readonly && !!inv.tariff;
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
        user.grants.length > 1
          ? t(
              "Seçili ortamın kayıtları. Ürün değiştirmek için üst menüden kapsamı seçin.",
              "Records in the selected environment. Switch scope in the header to change product.",
            )
          : t(
              "Bu oturum yalnız seçili kapsamı yönetir.",
              "This session manages the selected scope only.",
            ),
      ),
    ),
    list,
    detail,
  );
  const head = status.head;
  const now = Date.now();
  const current =
    head &&
    status.enabled &&
    head.matches &&
    Date.parse(head.expires) > now &&
    !status.stopped;
  const publication = status.stopped
    ? t("Erişim kapalı", "Access stopped")
    : !head
      ? t("İmzalı bağ yok", "No signed binding")
      : !head.matches || !status.enabled
        ? t("Kayıt farklı veya kapalı", "Registry differs or is disabled")
        : !current
          ? t("Süre doldu", "Expired")
          : head.mode === "check"
            ? t("Yalnız kontrol", "Check only")
            : status.paused
              ? t("Duraklatıldı", "Paused")
              : t("Etkin politika", "Active policy");
  const summary = box(
    "card",
    h(publication),
    hint(t("Durum anı", "Status as of") + " · " + new Date(now).toISOString()),
  );
  if (head)
    summary.append(
      el(
        "strong",
        head.route +
          " · r" +
          head.revision +
          " · " +
          t("Nesil ", "Generation ") +
          head.generation,
      ),
      hint(t("Geçerlilik sonu ", "Valid until ") + head.expires),
    );
  else
    summary.append(
      hint(
        t(
          "Kayıt ayarları tek başına bağlantı kanıtı sağlamaz.",
          "Registry settings alone cannot confirm connectivity.",
        ),
      ),
    );
  const stop = panel.querySelector("[data-stop]");
  if (stop) summary.append(stop);
  detail.append(summary);
  const checks = box(
    "card",
    h(t("Ürün bağlantısı", "Product connection")),
    hint(
      t(
        "Ürün sunucusunda yetkili kimlikle çalıştırın. Denetim iki dakika geçerlidir. E-posta gönderilmez.",
        "Run on the product server with the selected identity. The check lasts two minutes. No mail is sent.",
      ),
    ),
    el("code", "pnpm mail:check --probe"),
    button(t("Durumu yenile", "Refresh status"), () =>
      navigate("controls", false, false, true),
    ),
  );
  const certificates = box(
    "card",
    h(t("Sertifikalar", "Certificates")),
    hint(
      t(
        "Görünen süre imzalı kimlik bağının en geç sona ereceği zamandır. Gerçek sertifika önce sona erebilir.",
        "Expiry is the latest end of the signed identity binding. The certificate itself may expire earlier.",
      ),
    ),
  );
  const history = box(
    "card",
    h(t("Son erişim işlemleri", "Recent access changes")),
  );
  if (!head)
    checks.append(
      hint(
        t(
          "Bilinmiyor. Önce imzalı bir kontrol bağı yayımlayın.",
          "Unknown. Publish a signed check binding first.",
        ),
      ),
    );
  const seen = new Set();
  for (const peer of status.peers) {
    const key = status.keys.find((k) => k.id === peer.key);
    if (!seen.has(peer.certificate)) {
      seen.add(peer.certificate);
      const card = box(
        "stack",
        el("code", peer.certificate.slice(0, 16)),
        hint(
          peer.until ?? head?.expires ?? t("Süre bilinmiyor", "Expiry unknown"),
        ),
      );
      if (peer.validity) {
        const v = peer.validity;
        card.append(
          hint(t("Başlangıç", "Issued") + " · " + v.issued),
          hint(t("Yenileme hedefi", "Renewal target") + " · " + v.renewAt),
          hint(t("Sertifika bitişi", "Certificate expiry") + " · " + v.expires),
        );
      } else
        card.append(
          hint(
            t(
              "Sertifika kopyası doğrulanamadı. Yenileme zamanı bilinmiyor.",
              "Certificate copy unavailable or unmatched. Renewal time unknown.",
            ),
          ),
        );
      if (peer.revoked) card.append(el("strong", t("İptal edildi", "Revoked")));
      else if (!status.stopped)
        card.append(
          act(
            "certificate",
            t("Sertifikayı iptal et", "Revoke certificate"),
            t(
              "Bu sertifikayı kullanan tüm anahtarların erişimi kesilir.",
              "All keys using this certificate lose access.",
            ) +
              " · " +
              peer.certificate.slice(0, 16),
            peer.certificate,
          ),
        );
      certificates.append(card);
    }
    if (
      current &&
      !peer.until &&
      (!peer.validity || Date.parse(peer.validity.expires) > now) &&
      !peer.revoked &&
      key &&
      (head.requested || !key.scopes.includes("messages.write")) &&
      !key.revoked &&
      Date.parse(key.expiresAt) > now
    ) {
      const last = status.checks.find(
        (x) =>
          Date.parse(x.deadline) > now &&
          (!x.completed ||
            x.credential === key.id ||
            Date.parse(x.issued) + 5000 > now),
      );
      if (last) {
        const next =
          last.completed && last.credential !== key.id
            ? new Date(Date.parse(last.issued) + 5000).toISOString()
            : last.deadline;
        checks.append(
          hint(
            key.id.slice(0, 12) +
              " · " +
              t("Sonraki denetim", "Next check") +
              " · " +
              next,
          ),
        );
        continue;
      }
      checks.append(
        act(
          "probe",
          t("Bağlantıyı denetle", "Check connection") +
            " · " +
            key.scopes.join(", ") +
            " · " +
            key.id.slice(0, 12),
          t(
            "Seçili kimlik için tek kullanımlık denetim açılır. Sonucu görmek için durumu yenileyin.",
            "Opens a single-use check for this identity. Refresh status to see the result.",
          ),
          key.id,
        ),
      );
    }
  }
  if (!seen.size)
    certificates.append(
      hint(t("Kayıtlı sertifika yok.", "No registered certificate.")),
    );
  if (current && !checks.querySelector(".danger") && !status.checks.length)
    checks.append(
      hint(
        t(
          "Uygun kimlik bulunamadı. Sertifika, yetki ve yayın talebini inceleyin.",
          "No eligible identity. Review the certificate, rights and release request.",
        ),
      ),
    );
  const seenChecks = new Set();
  for (const item of status.checks) {
    const live =
      current &&
      head.generation === item.generation &&
      status.peers.some(
        (p) => p.certificate === item.certificate && !p.revoked,
      ) &&
      status.keys.some((k) => k.id === item.credential && !k.revoked);
    const old =
      seenChecks.has(item.credential) ||
      (item.completed && Date.parse(item.deadline) <= now);
    seenChecks.add(item.credential);
    const result = old
      ? t("Geçmiş denetim", "Historical check")
      : !live
        ? t("Tekrar doğrulayın", "Verify again")
        : item.completed
          ? t("Bağlantı doğrulandı", "Connection verified")
          : Date.parse(item.deadline) <= now
            ? t("Yanıt alınamadı", "No response")
            : t("Yanıt bekleniyor", "Awaiting response");
    checks.append(
      box(
        "stack",
        el("strong", result + " · " + item.credential.slice(0, 12)),
        hint(item.id + " · " + (item.completed ?? item.deadline)),
      ),
    );
  }
  checks.append(
    hint(
      t(
        "Bağlantı sonucu gönderim izni vermez. Teslimat ve hesap sağlığını ayrıca kontrol edin.",
        "A verified connection grants no sending permission. Check delivery and account health separately.",
      ),
    ),
  );
  for (const item of status.recent)
    history.append(
      el(
        "p",
        item.recorded +
          " · r" +
          item.revision +
          " · " +
          ({
            pause: t("Duraklatma", "Pause"),
            resume: t("Sürdürme", "Resume"),
            revoke: t("İptal", "Revocation"),
            stop: t("Tam durdurma", "Stop access"),
          }[item.action] ?? item.action) +
          " · " +
          item.ticket +
          " · " +
          (item.credential_id?.slice(0, 12) ?? user.app),
      ),
    );
  if (!status.recent.length && !status.releases.length && !status.checks.length)
    history.append(hint(t("Henüz bir işlem yok.", "No changes yet.")));
  for (const release of status.releases)
    history.append(
      el(
        "p",
        release.recorded +
          " · " +
          release.route +
          " · r" +
          release.revision +
          " · " +
          release.mode +
          " · " +
          release.generation,
      ),
    );
  for (const check of status.checks)
    history.append(
      el(
        "p",
        check.issued +
          " · " +
          t("Bağlantı", "Connection") +
          " · " +
          check.credential.slice(0, 12) +
          " · " +
          (check.completed ?? "—"),
      ),
    );
  const events = [...history.children].slice(1);
  const filter = el("input");
  filter.type = "search";
  filter.placeholder = t(
    "İşlem, tarih, sürüm veya iş kaydı",
    "Action, date, version or ticket",
  );
  filter.setAttribute("aria-label", filter.placeholder);
  const empty = hint(
    t("Son kayıtlar arasında eşleşme yok.", "No recent records match."),
  );
  empty.hidden = true;
  history.firstChild.after(filter);
  history.append(empty);
  filter.oninput = () => {
    for (const e of events)
      e.hidden = !e.textContent
        .toLowerCase()
        .includes(filter.value.trim().toLowerCase());
    empty.hidden = events.some((e) => !e.hidden);
  };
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
        (inv.tariff?.revision ?? t("Kapasite tanımsız", "Capacity missing")),
    ),
    el("strong", budget(inv.limits)),
    hint(
      t("Eşzamanlı devir", "Concurrent handoffs") +
        " · " +
        inv.concurrent +
        " / " +
        t("Alıcı başına saatlik", "Hourly per recipient") +
        " · " +
        inv.recipientHour,
    ),
    button(t("Teslimat raporu", "Delivery report"), () =>
      navigate("report", true),
    ),
  );
  const menu = box("row application-sections");
  const content = box("stack");
  const senders = box(
    "card",
    h(t("Göndericiler ve DNS", "Senders and DNS")),
    ...inv.senders.map((x) => el("strong", x.profile + " · " + x.domain)),
    hint(
      inv.routes.includes("sink")
        ? t(
            "İki yerel rota da gerçek posta göndermez. DNS kaydı gerekmez.",
            "Both local routes are offline. No DNS records are required.",
          )
        : t(
            "DKIM, DMARC, MAIL FROM, SPF ve yanıt kutusu birlikte doğrulanır. DNS değişikliği alan adı sahibine aittir.",
            "Verify DKIM, DMARC, MAIL FROM, SPF and the reply mailbox together. Only the domain owner changes DNS.",
          ),
    ),
    el("strong", inv.routes.join(" · ")),
    hint(
      t(
        "Rota değişikliği yalnız yeni iletilere uygulanır. Otomatik geçiş kapalı.",
        "Only new messages follow a route change. Automatic failover is off.",
      ),
    ),
  );
  if (user.role === "admin" && !inv.routes.includes("sink")) {
    const p = data.preview;
    if (!p || !p.fresh)
      senders.append(
        el(
          "strong",
          t(
            "Güncel kanıt yok. Yayın kapalı.",
            "No current evidence. Publication blocked.",
          ),
        ),
      );
    if (p) {
      senders.append(
        hint(p.observed),
        ...p.rows.map((row) =>
          el(
            "p",
            row.domain +
              " · " +
              (row.errors.join(", ") ||
                t("Kayıtlar eşleşiyor", "Records match")),
          ),
        ),
      );
      for (const row of p.rows)
        for (const r of row.records) {
          senders.append(
            box(
              "stack",
              el("strong", r.type + " · " + r.name + " · TTL " + row.ttl),
              hint(t("Beklenen", "Expected") + " · " + r.expected),
              hint(
                t("Ölçülen", "Observed") +
                  " · " +
                  (r.observed.join(" / ") || "—"),
              ),
            ),
          );
        }
      cap.append(
        hint(
          t("Hesabın gözlenen kalan hakkı", "Observed account headroom") +
            " · " +
            p.remaining +
            " / 24h · " +
            p.second +
            " / s",
        ),
        el(
          "strong",
          t("Uygulamaya ayrılan", "Allocated to application") +
            " · " +
            p.ceiling.day +
            " / 24h · " +
            p.ceiling.second +
            " / s",
        ),
      );
    }
  }
  const pages = [
    [t("Genel bakış ve API anahtarları", "Overview and API keys"), panel],
    ...(user.role === "admin"
      ? [[t("Şablon izinleri", "Template grants"), about]]
      : []),
    [t("Göndericiler", "Senders"), senders],
    [t("Sertifikalar", "Certificates"), certificates],
    [t("Bağlantı", "Connection"), checks],
    [t("Erişim geçmişi", "Access history"), history],
    [t("Kota ve bütçe", "Quota and budget"), cap],
  ];
  const timestamps = [
    head?.expires,
    data.preview?.until,
    ...status.checks.map((x) => x.deadline),
    ...status.keys.map((x) => x.expiresAt),
    ...status.peers.map((x) => x.until),
  ]
    .map((x) => (typeof x === "number" ? x : Date.parse(x)))
    .filter((x) => x > now);
  const staleAt = Math.min(now + 120000, ...timestamps);
  function expireSnapshot() {
    if (Date.now() < staleAt || summary.dataset.stale) return;
    summary.dataset.stale = "1";
    summary.querySelector("h2").textContent = t(
      "Durumu yenileyin",
      "Refresh status",
    );
    checks.replaceChildren(
      h(t("Tekrar doğrulayın", "Verify again")),
      button(t("Durumu yenile", "Refresh status"), () =>
        navigate("controls", false, false, true),
      ),
    );
    if (data.preview)
      senders.prepend(el("strong", t("Tekrar doğrulayın", "Verify again")));
  }
  setTimeout(expireSnapshot, Math.max(1, staleAt - Date.now() + 10));
  function tab(i) {
    expireSnapshot();
    section.value = String(i);
    content.replaceChildren(pages[i][1]);
    Array.from(menu.children).forEach((b, j) =>
      b.setAttribute("aria-current", String(j === i)),
    );
  }
  pages.forEach(([title], i) => menu.append(button(title, () => tab(i))));
  const section = select(
    pages.map(([text], i) => [String(i), text]),
    t("Uygulama bölümü", "Application section"),
    (value) => tab(Number(value)),
  );
  section.className = "application-section";
  detail.append(menu, section, content);
  tab(connection ? pages.findIndex((x) => x[1] === checks) : 0);
  if (user.role !== "admin") return root;
  const search = el("input");
  search.type = "search";
  search.maxLength = 64;
  search.placeholder = t("Ad veya teknik kapsam", "Name or technical scope");
  search.setAttribute("aria-label", search.placeholder);
  const phase = select(
    [
      ["", t("Tüm durumlar", "All states")],
      ...Object.entries(phases).filter(([x]) => x !== "stale"),
    ],
    t("Durum", "Status"),
  );
  const provider = select(
    [["", t("Tüm rotalar", "All routes")], ...inv.routes.map((x) => [x, x])],
    t("Sağlayıcı", "Provider"),
  );
  const results = box("stack");
  results.setAttribute("aria-live", "polite");
  const filterButton = button(t("Filtrele", "Filter"), async () =>
    load(filters()),
  );
  search.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) filterButton.click();
  };
  list.append(
    box("row application-filters", search, phase, provider, filterButton),
    results,
  );
  const filters = () => ({
    phase: phase.value || undefined,
    provider: provider.value || undefined,
    search: search.value,
  });
  async function load(criteria, after) {
    rows(await command("applicationStatus", { ...criteria, after }), criteria);
  }
  function rows(page, previous = { search: "" }) {
    results.replaceChildren();
    if (!page.items.length)
      results.append(
        hint(
          previous.phase || previous.search || previous.provider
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
        el(
          "span",
          head?.proposal === item.digest && item.scope === user.scope
            ? publication
            : phases[item.phase],
          "tag",
        ),
      );
      if (admin && (item.scope === user.scope || item.phase === "draft")) {
        const review = button(t("İncele", "Review"), () =>
          wizard(item, item.scope === user.scope),
        );
        review.setAttribute(
          "aria-label",
          review.textContent + " · " + item.scope,
        );
        line.append(review);
      }
      results.append(line);
    }
    if (page.more) {
      results.append(
        button(t("Sonraki sayfa", "Next page"), async () => {
          const criteria = filters();
          await load(
            criteria,
            JSON.stringify(criteria) === JSON.stringify(previous)
              ? page.items.at(-1).scope
              : undefined,
          );
        }),
      );
    }
  }
  rows(data);
  if (admin)
    heading.append(
      button(
        t("Bu uygulamayı düzenle", "Edit current application"),
        async () => {
          const page = await command("applicationStatus", {
            currentOnly: true,
          });
          const item = page.items[0];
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
    const labels = {
      name: t("Görünen ad", "Display name"),
      team: t("Sorumlu ekip", "Owner team"),
      backup: t("Yedek sorumlu", "Backup owner"),
      purpose: t("Amaç", "Purpose"),
      grants: t("Şablonlar", "Templates"),
      keys: t("API yetkileri", "API rights"),
      copies: "CC / BCC",
      route: t("Sağlayıcı", "Provider"),
      second: t("Alıcı / saniye", "Recipients / second"),
      day: t("Alıcı / 24 saat", "Recipients / 24 hours"),
      monthlyMicros: t("Mikro USD / ay", "Micro USD / month"),
    };
    const display = (value) =>
      typeof value === "boolean"
        ? value
          ? t("Açık", "Yes")
          : t("Kapalı", "No")
        : String(value) || "—";
    const copiesAllowed = () =>
      s.grants.length &&
      s.grants.every((id) => inv.grants.some((g) => g.id === id && g.copies));

    let slug = item?.scope.split("/")[2] ?? (installed ? user.app : "");
    const subject = () =>
      [user.organization, user.project, slug, user.environment].join("/");
    const old = [...root.childNodes];
    const invalid = () =>
      (s.copies && !copiesAllowed()) ||
      s.grants.some((id) => !inv.grants.some((g) => g.id === id)) ||
      s.keys.some((k) => !inv.keys.includes(k)) ||
      !inv.routes.includes(s.route) ||
      ["day", "second", "monthlyMicros"].some(
        (k) => !Number.isSafeInteger(s[k]) || s[k] < 1 || s[k] > inv.limits[k],
      );
    const stale = t(
      "Kayıtlı izinleri, rotayı ve üst sınırları yeniden kontrol edin.",
      "Review saved rights, route and ceilings.",
    );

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
        input.maxLength = 48;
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
          input.setCustomValidity(
            !installed && slug === user.app
              ? t(
                  "Bu ad seçili uygulamaya ait. Yeni bir teknik ad girin.",
                  "This ID belongs to the current application. Enter a new ID.",
                )
              : "",
          );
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
      if (invalid()) {
        notice(stale, true);
        return;
      }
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
      form.inert = true;
      let saved;
      try {
        saved = await command("applicationSave", {
          ...change,
          subject: subject(),
          revision: item?.revision ?? 0,
          spec: s,
          submit,
        });
      } finally {
        form.inert = false;
      }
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
        field("name", labels.name);
        field(
          "slug",
          t("Teknik ad · sonradan değişmez", "Technical ID · permanent"),
        );
        field("purpose", labels.purpose);
        field("team", labels.team);
        field("backup", labels.backup);
        form.append(
          hint(
            installed
              ? t(
                  "Bu form bir yetki önerisidir. Gereken erişimleri açıkça seçin. Yalnız kaydedilen öneriler geri yüklenir.",
                  "This form proposes access. Select every required permission explicitly. Only saved proposals are restored.",
                )
              : t(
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
        for (const id of s.grants.filter(
          (id) => !inv.grants.some((g) => g.id === id),
        ))
          form.append(
            button(
              t("Geçersiz izni kaldır", "Remove unavailable grant") +
                " · " +
                id,
              () => {
                setDirty(true);
                s.grants = s.grants.filter((x) => x !== id);
                s.copies = false;
                step(1);
              },
            ),
          );
        for (const g of inv.grants) check("grants", g.id, grant(g));
        if (s.copies && !copiesAllowed())
          form.append(
            button(
              t(
                "Geçersiz CC ve BCC iznini kaldır",
                "Remove unavailable CC and BCC permission",
              ),
              () => {
                setDirty(true);
                s.copies = false;
                step(1);
              },
            ),
          );
        if (copiesAllowed())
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
          for (const key of s.keys.filter((k) => !inv.keys.includes(k)))
            form.append(
              button(
                t("Geçersiz yetkiyi kaldır", "Remove unavailable right") +
                  " · " +
                  key,
                () => {
                  setDirty(true);
                  s.keys = s.keys.filter((k) => k !== key);
                  step(2);
                },
              ),
            );
          for (const k of inv.keys) check("keys", k, el("strong", k));
        }
        const route = select(
          inv.routes.map((x) => [x, x]),
          t("Rota", "Route"),
        );
        route.required = true;
        route.value = s.route;
        route.onchange = () => (s.route = route.value);
        form.append(
          el("span", t("Sağlayıcı", "Provider")),
          route,
          hint(t("Üst sınır", "Ceiling") + " · " + budget(inv.limits)),
        );
        field("second", labels.second, inv.limits.second);
        field("day", labels.day, inv.limits.day);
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
                  labels[k] +
                    " · " +
                    display(item.spec[k]) +
                    " → " +
                    display(s[k]),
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
      if (invalid()) form.append(el("p", stale, "attention"));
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
      if (
        i === 3 &&
        installed &&
        (!s.keys.length ||
          (s.keys.includes("messages.write") && !s.grants.length))
      ) {
        form.append(
          el(
            "p",
            t(
              "En az bir API yetkisi seçin. Gönderim için bir şablon da seçmeniz gerekir.",
              "Select an API right. Sending requires a template as well.",
            ),
            "attention",
          ),
        );
        next.disabled = true;
      }
      if (i === 3 && installed && !inv.routes.includes("sink")) {
        const p = data.preview;
        if (
          !p ||
          !p.fresh ||
          Date.now() >= p.until ||
          p.rows.some((x) => x.errors.length) ||
          s.day > p.ceiling.day ||
          s.second > p.ceiling.second
        ) {
          next.disabled = true;
          form.append(
            el(
              "p",
              t(
                "Yayın için gönderici kayıtlarını, sağlayıcı ölçümünü ve ayrılan kotayı kontrol edin. Taslağı kaydedip sayfayı yenileyin.",
                "Check sender records, provider evidence and allocated quota before publication. Save the draft and refresh.",
              ),
              "attention",
            ),
          );
        }
      }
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
