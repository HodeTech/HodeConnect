export function tasks(ui, view, user, navigate) {
  const { t, box, button, el, select, command, notice, confirmChange } = ui;
  const english = t(false, true);
  let reportDays = 7;
  function metrics(items) {
    return box(
      "metrics",
      ...items.map(([name, value]) =>
        box("card", el("small", name), el("b", value ?? "—")),
      ),
    );
  }
  async function report(days = reportDays) {
    const d = await command("report", { days });
    reportDays = days;
    const choose = select(
      [1, 7, 30].map((n) => [n, n + t(" gün", n === 1 ? " day" : " days")]),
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
        button(t("Yenile", "Refresh"), () => navigate("report")),
      ),
      el(
        "p",
        t("Kabul dönemi · UTC ", "Admission period · UTC ") +
          d.start.slice(0, 10) +
          " → " +
          d.end.slice(0, 10) +
          t(" (bitiş hariç)", " (exclusive)"),
      ),
      el(
        "p",
        t("Veri anı · ", "Snapshot · ") +
          d.asOf.slice(0, 19).replace("T", " ") +
          " UTC",
      ),
    );
    if (d.summary) appendSummary(root, d);
    appendCosts(root, d);
    return root;
  }
  function appendSummary(root, d) {
    const s = d.summary;
    const feeds = {
      synthetic: t(
        "Geliştirme · Sentetik alıcı",
        "Development · Synthetic sink",
      ),
      current: t("Güncel", "Current"),
      missing: t("Eksik", "Missing"),
      stale: t("Güncel değil", "Stale"),
    };
    const tag =
      user.environment === "staging" && d.feed !== "synthetic"
        ? t("Amazon SES · Gerçek test · ", "Amazon SES · Real test · ")
        : "";
    root.append(
      el("p", tag + t("Olay akışı · ", "Feed · ") + feeds[d.feed], "tag"),
    );
    const percent = new Intl.NumberFormat(english ? "en" : "tr", {
      style: "percent",
      maximumFractionDigits: 2,
    });
    const percentage = (value) => (value == null ? "—" : percent.format(value));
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
        [t("Teslim oranı", "Delivery rate"), percentage(d.rate)],
        [t("Şikâyet", "Complaints"), s.complaints],
        [t("Geçici ret", "Soft bounce"), s.soft_bounces],
        [t("Engellenen", "Suppressed"), s.suppressed],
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
    const ms = (a) =>
      a
        ?.map((value) => (value == null ? "—" : Math.round(value)))
        .join(" / ") ?? "—";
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
  function appendCosts(root, d) {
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
      if (m.state === "unknown")
        result.append(
          el(
            "p",
            t(
              "Yeniden göndermeyin. Operasyon ekibiyle teslim kanıtını doğrulayın.",
              "Do not resend. Ask operations to reconcile delivery evidence.",
            ),
            "stale",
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
      const control = button(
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
          notice(t("İşlem kaydedildi.", "Change recorded."));
        },
        "danger",
      );
      if (key)
        control.setAttribute("aria-label", label + " · " + key.slice(0, 12));
      if (user.readonly) control.disabled = true;
      return control;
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
  return { report, controls, find };
}
