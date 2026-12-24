export function tasks(ui, view, user, navigate) {
  const { t, box, button, el, select, command, notice, confirmChange } = ui;
  const english = t(false, true);
  let reportDays = 7;
  const stateText = (key) =>
    ({
      scheduled: t("Planlandı", "Scheduled"),
      queued: t("Kuyrukta", "Queued"),
      dispatching: t("Aktarılıyor", "Dispatching"),
      retry_wait: t("Tekrar denenecek", "Retry pending"),
      unknown: t("Sonuç belirsiz", "Outcome unknown"),
      submitted: t("Sağlayıcı kabul etti", "Accepted by provider"),
      delayed: t("Teslim gecikti", "Delayed"),
      delivered: t("Teslim edildi", "Delivered"),
      bounced: t("Geri döndü", "Bounced"),
      complained: t("Şikâyet alındı", "Complaint"),
      suppressed: t("Engellendi", "Suppressed"),
      failed: t("Başarısız", "Failed"),
      expired: t("Süresi doldu", "Expired"),
      cancelled: t("İptal edildi", "Cancelled"),
      hard_bounce: t("Kalıcı ret", "Hard bounce"),
      soft_bounce: t("Geçici ret", "Soft bounce"),
      complaint: t("Şikâyet", "Complaint"),
      accepted: t("Sağlayıcı kabul etti", "Accepted by provider"),
      rejected: t("Reddedildi", "Rejected"),
    })[key] ?? key;
  const utc = (value) =>
    value
      ? new Date(value).toISOString().slice(0, 19).replace("T", " ") + " UTC"
      : "—";
  const fact = (label, value) =>
    box("fact", el("small", label), el("b", value));
  const summary = (label, content) => {
    const details = el("details");
    details.className = "breakdown";
    details.append(el("summary", label), content);
    return details;
  };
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
        el(
          "h1",
          user.role === "finance"
            ? t("Maliyet ve mutabakat", "Costs and reconciliation")
            : t("Teslimat ve maliyet", "Delivery and costs"),
        ),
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
    root.classList.add("mail-report");
    if (d.summary) appendSummary(root, d);
    appendCosts(root, d);
    return root;
  }
  function appendSummary(root, d) {
    const s = d.summary;
    const feeds = {
      synthetic: t("Sentetik teslimat", "Synthetic sink"),
      current: t("Güncel", "Current"),
      missing: t("Eksik", "Missing"),
      stale: t("Güncel değil", "Stale"),
    };
    const tag =
      user.provider === "ses-sandbox" || user.provider === "ses-test"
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
    if (s.unknown || s.disputed || s.failed || s.delayed) {
      const attention = box(
        "attention",
        el("h2", t("İnceleme gereken iletiler", "Messages to review")),
      );
      const counts = [
        [t("Belirsiz", "Unknown"), s.unknown],
        [t("Çelişkili kanıt", "Disputed"), s.disputed],
        [t("Başarısız", "Failed"), s.failed],
        [t("Geciken", "Delayed"), s.delayed],
      ];
      attention.append(
        el(
          "strong",
          counts
            .filter(([, count]) => count)
            .map(([label, n]) => label + " · " + n)
            .join("     /     "),
        ),
        el(
          "p",
          t(
            "Mesaj kimliğiyle kanıtı inceleyin. Belirsiz veya geciken iletileri yeniden göndermeyin.",
            "Look up the message ID. Do not resend uncertain or delayed messages.",
          ),
        ),
        button(t("Mesajı incele", "Inspect a message"), () =>
          navigate("find", true),
        ),
      );
      root.append(attention);
    }
    if (!s.admitted)
      root.append(
        el(
          "p",
          t(
            d.feed === "synthetic"
              ? "Bu dönemde mesaj yok. API konsolundan örnek oluşturabilirsiniz."
              : "Bu dönemde mesaj yok. Uygulamayı ve tarih aralığını kontrol edin. Yeni gönderimler gerçek alıcılara ulaşabilir.",
            d.feed === "synthetic"
              ? "No messages in this period. Create a sample in the API console."
              : "No messages in this period. Check the application and date range. New sends may reach real recipients.",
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
      ]),
      el(
        "p",
        t(
          "Teslim oranı, teslim edilenlerin sağlayıcı kabulüne oranıdır. Kanıt eksikse veya payda sıfırsa gösterilmez.",
          "Delivery rate uses provider acceptances as denominator. Missing evidence or a zero denominator leaves it blank.",
        ),
        "caption",
      ),
      summary(
        t(
          "Kuyruk, ret ve iptal ayrıntıları",
          "Queue, bounce and cancellation details",
        ),
        metrics([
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
          [t("Başarısız", "Failed"), s.failed],
          [t("İptal", "Cancelled"), s.cancelled],
        ]),
      ),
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
            stateText(a.state) +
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
          el("b", v.day + " · " + stateText(v.kind) + " × " + v.count),
          el(
            "small",
            t("İlk olay / son alım ", "First event / last receipt ") +
              utc(v.first_event) +
              " / " +
              utc(v.last_receipt),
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
  function amount(value) {
    if (value == null) return "—";
    const n = BigInt(value),
      abs = n < 0n ? -n : n;
    const decimal = (abs % 1000000n)
      .toString()
      .padStart(6, "0")
      .replace(/0+$/, "");
    return (
      (n < 0n ? "−" : "") +
      (abs / 1000000n).toLocaleString(english ? "en" : "tr") +
      (decimal ? (english ? "." : ",") + decimal : "")
    );
  }
  function appendCosts(root, d) {
    const costs = box(
      "card",
      el("h2", t("Dönem maliyetleri", "Period costs")),
      el(
        "p",
        t(
          "Tutarlar belirtilen para birimindedir. Fark = fatura − düzeltme − tahmin. Eksik kayıtlar çizgiyle gösterilir.",
          "Amounts use the indicated currency. Difference = invoice − adjustment − estimate. A dash means no evidence.",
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
        box(
          "row",
          el("h3", v.currency),
          el(
            "span",
            v.invoiced == null
              ? t("Fatura bekleniyor", "Awaiting invoice")
              : v.difference === "0"
                ? t("Tutarlar eşleşiyor", "Reconciled")
                : t("Farkı inceleyin", "Review difference"),
            v.invoiced == null || v.difference !== "0"
              ? "pill review"
              : "pill active",
          ),
        ),
        metrics([
          [t("Ücretli deneme", "Billable attempts"), v.attempts],
          [t("Fatura sürümü", "Invoice revision"), v.revision],
          [t("Tahmin", "Estimate"), amount(v.debit)],
          [t("Rezerve", "Held"), amount(v.held)],
          [t("Fatura", "Invoice"), amount(v.invoiced)],
          [t("Düzeltme", "Adjustment"), amount(v.adjustment)],
          [t("Fark", "Difference"), amount(v.difference)],
        ]),
      );
    root.append(costs);
  }
  function find() {
    const id = el("input");
    id.placeholder = "msg_…";
    id.autocomplete = "off";
    id.spellcheck = false;
    id.maxLength = 68;
    id.setAttribute("autocapitalize", "none");
    id.setAttribute("aria-label", t("Mesaj kimliği", "Message ID"));
    const result = box("stack");
    result.setAttribute("aria-live", "polite");
    id.oninput = () => {
      id.removeAttribute("aria-invalid");
      result.replaceChildren();
    };
    const submit = button(t("Durumu getir", "Find status"), async () => {
      result.replaceChildren();
      const requested = id.value.trim();
      if (!/^msg_[a-zA-Z0-9_-]{16,64}$/.test(requested)) {
        id.setAttribute("aria-invalid", "true");
        notice(
          t(
            "API yanıtındaki msg_ ile başlayan tam kimliği girin.",
            "Enter the complete ID beginning with msg_ from the API response.",
          ),
          true,
        );
        id.focus();
        return;
      }
      const {
        message: m,
        timeline,
        truncated,
      } = await command("find", { id: requested });
      if (id.value.trim() !== requested || m.id !== requested) return;
      const heading = el("h2", stateText(m.state));
      heading.tabIndex = -1;
      const tools = box("row", el("code", m.id));
      if (navigator.clipboard?.writeText)
        tools.append(
          button(t("Kimliği kopyala", "Copy ID"), async () => {
            try {
              await navigator.clipboard.writeText(m.id);
              notice(t("Mesaj kimliği kopyalandı.", "Message ID copied."));
            } catch {
              notice(
                t(
                  "Kimliği seçip elle kopyalayın.",
                  "Select the ID and copy it manually.",
                ),
                true,
              );
            }
          }),
        );
      result.append(
        tools,
        box(
          "row",
          heading,
          el("span", m.profile + " · r" + m.revision + " · " + m.state, "pill"),
        ),
      );
      const next =
        {
          unknown: t(
            "Yeniden göndermeyin. Operasyon ekibiyle teslim kanıtını doğrulayın.",
            "Do not resend. Ask operations to reconcile delivery evidence.",
          ),
          delayed: t(
            "Teslimat gecikti. Yeni bir gönderim başlatmadan sonraki sağlayıcı olayını bekleyin.",
            "Delivery is delayed. Wait for the next provider event without resending.",
          ),
          submitted: t(
            "Sağlayıcı kabul etti. Teslim kanıtı henüz gelmedi.",
            "The provider accepted the message. Delivery evidence is pending.",
          ),
          failed: t(
            "Gönderim durdu. Kapsamı ve sağlayıcı kayıtlarını operasyon ekibiyle inceleyin.",
            "Delivery stopped. Review the scope and provider records with operations.",
          ),
          delivered: t(
            "Teslim kaydı alındı. Bu kayıt iletinin okunduğunu göstermez.",
            "Delivery recorded. This does not establish that the message was read.",
          ),
          cancelled: t(
            "İptal kaydedildi. Yeni işlem gerekmez.",
            "Cancellation recorded. No further action required.",
          ),
          expired: t(
            "Gönderim penceresi kapandı. Ürün tarafındaki işlemi kontrol edin.",
            "The send window closed. Check the originating product operation.",
          ),
        }[m.state] ??
        (["complained", "suppressed", "bounced"].includes(m.state)
          ? t(
              "Tekrar göndermeyin. İzinleri ve engelleme kaydını kontrol edin.",
              "Do not resend. Check consent and suppression records.",
            )
          : t(
              "Durum güncellemesini bekleyin. İkinci gönderim başlatmayın.",
              "Wait for a status update. Do not start another send.",
            ));
      result.append(
        el(
          "p",
          next,
          [
            "failed",
            "unknown",
            "delayed",
            "bounced",
            "complained",
            "suppressed",
          ].includes(m.state)
            ? "attention"
            : "hint",
        ),
        box(
          "facts",
          fact(t("Kabul", "Admitted"), utc(m.admitted)),
          fact(t("Son değişiklik", "Last change"), utc(m.changed)),
          fact(t("Hazır", "Ready"), utc(m.due)),
          fact(t("Son süre", "Deadline"), utc(m.deadline)),
        ),
        el("h3", t("Teslimat geçmişi", "Delivery timeline")),
      );
      heading.focus();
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
            el("b", stateText(e.kind)),
            el(
              "p",
              t("Olay / alım ", "Event / received ") +
                utc(e.occurred_at) +
                " / " +
                utc(e.received_at),
            ),
          ),
        );
    });
    submit.classList.add("primary");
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
      box("search-message", id, submit),
      result,
    );
  }
  async function controls() {
    const c = await command("controls");
    const panel = box(
      "stack",
      box(
        "row",
        el("h1", user.project + " / " + user.app),
        button(t("Yenile", "Refresh"), () => navigate("controls")),
      ),
      box(
        "card",
        box(
          "row",
          el(
            "h2",
            c.paused
              ? t("Duraklatıldı", "Paused")
              : c.enabled
                ? t("Etkin", "Active")
                : t("Yapılandırmada kapalı", "Disabled in configuration"),
          ),
          el("span", user.environment + " · r" + c.revision, "tag"),
        ),
        el(
          "p",
          user.provider === "sink"
            ? t(
                "Sentetik teslimat. Gerçek e-posta gönderilmez.",
                "Synthetic delivery. No real email leaves this environment.",
              )
            : t(
                "Gerçek alıcılara ulaşabilir. Bu durum yalnız uygulama ayarını gösterir. Sağlayıcı ve kota ayrıca doğrulanır.",
                "Mail can reach real recipients. This status reflects application configuration only. Check provider and quota separately.",
              ),
          "hint",
        ),
        box(
          "facts",
          fact(t("Rota", "Route"), user.provider),
          fact(
            t("Gönderici profilleri", "Sender profiles"),
            user.senders.join(", "),
          ),
          fact(t("İstek / dakika", "Requests / minute"), user.limitPerMinute),
          fact(
            t("Alıcı başına / saat", "Per recipient / hour"),
            user.recipientLimitPerHour,
          ),
        ),
      ),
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
    if (!c.paused && c.enabled)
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
    if (c.paused)
      panel.append(
        el(
          "p",
          t(
            "Yeniden açma bağımsız operatör incelemesi gerektirir.",
            "An independent operator must review resumption.",
          ),
          "attention",
        ),
      );
    panel.append(
      el("h2", t("Uygulama anahtarları", "Application credentials")),
      el(
        "p",
        t(
          "Yalnız seçilen anahtar iptal edilir. Yeni anahtarları da durdurmak için kapsamı duraklatın.",
          "Revocation only affects the selected credential. Pause the scope to stop new credentials too.",
        ),
        "caption",
      ),
    );
    for (const key of c.keys)
      panel.append(
        box(
          "row credential",
          box(
            "stack",
            el("strong", key.scopes.join(", ")),
            el(
              "small",
              key.id.slice(0, 12) +
                t(" · Bitiş ", " · Expires ") +
                utc(key.expiresAt),
            ),
          ),
          key.revoked
            ? el("b", t("İptal edildi", "Revoked"))
            : Date.parse(key.expiresAt) <= Date.now()
              ? el("b", t("Süresi doldu", "Expired"))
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
