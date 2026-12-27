export const deliveryState = (t, key) =>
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
function csvCell(value) {
  const cell = String(value ?? "");
  const safe =
    /^\s*[=+@-]/.test(cell) && !/^-?\d+$/.test(cell) ? "'" + cell : cell;
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}
export function tasks(ui, view, user, navigate) {
  const { t, box, button, el, select, command, notice, confirmChange } = ui;
  const english = t(false, true);
  let reportDays = 7;
  function duration(seconds) {
    const s = Math.max(0, Math.round(seconds));
    if (s < 60) return s + t(" sn", " s");
    return s < 3600
      ? Math.floor(s / 60) + t(" dk", " min")
      : Math.floor(s / 3600) +
          t(" sa ", " h ") +
          Math.floor((s % 3600) / 60) +
          t(" dk", " min");
  }
  const stateText = (key) => deliveryState(t, key);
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
  async function report(days = reportDays, finance = false) {
    const d = await command("report", {
      days,
      ...(finance ? { finance: true } : {}),
    });
    reportDays = days;
    const choose = select(
      [1, 7, 30].map((n) => [n, n + t(" gün", n === 1 ? " day" : " days")]),
      t("Dönem", "Period"),
      async (n) => {
        choose.value = String(days);
        choose.disabled = true;
        try {
          const next = await report(Number(n), finance);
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
          finance
            ? t("Maliyet ve mutabakat", "Costs and reconciliation")
            : t("Teslimat özeti", "Delivery overview"),
        ),
        choose,
        button(t("Yenile", "Refresh"), () =>
          navigate(finance ? "finance" : "report"),
        ),
      ),
      el(
        "p",
        (finance
          ? t("Deneme dönemi · UTC ", "Attempt period · UTC ")
          : t("Kabul dönemi · UTC ", "Admission period · UTC ")) +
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
    root.children[2].className = "caption";
    if (!finance && d.summary) appendSummary(root, d);
    if (finance) appendCosts(root, d, finance);
    else if (user.role === "admin")
      root.append(
        button(t("Finans ayrıntılarını aç", "Open finance"), () =>
          navigate("finance", true),
        ),
      );
    return root;
  }
  function providerTag(d) {
    if (d.simulator)
      return t("Amazon SES · Simülatör · ", "Amazon SES · Simulator · ");
    if (["ses-sandbox", "ses-test"].includes(user.provider))
      return t("Amazon SES · ", "Amazon SES · ");
    return "";
  }
  function appendSummary(root, d) {
    const s = d.summary;
    const feeds = {
      synthetic: t("Sentetik teslimat", "Synthetic sink"),
      current: t("Güncel", "Current"),
      missing: t("Eksik", "Missing"),
      stale: t("Güncel değil", "Stale"),
    };
    const tag = providerTag(d);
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
    const queue = box(
      "card queue",
      box(
        "row",
        el("h2", t("İşlem bekleyenler", "Work queue")),
        button(t("Kimlikle ara", "Look up by ID"), () =>
          navigate("find", true),
        ),
      ),
    );
    const groups = [
      [
        "review",
        t("İnceleme", "Review"),
        ["failed", "unknown", "expired", "delayed"],
      ],
      [
        "waiting",
        t("Sırada", "In queue"),
        ["scheduled", "queued", "retry_wait", "dispatching"],
      ],
      ["submitted", t("Sağlayıcıda", "At provider"), ["submitted"]],
    ];
    const lanes = box("lanes");
    const tickets = box("stack queue-items");
    tickets.setAttribute("aria-live", "polite");
    const inspect = (key) => {
      const group = groups.find(([id]) => id === key);
      for (const tab of lanes.children)
        tab.setAttribute("aria-pressed", String(tab.dataset.key === key));
      const rows = d.ages.filter((r) => group[2].includes(r.state));
      tickets.replaceChildren();
      if (!rows.length)
        tickets.append(
          el(
            "p",
            t("Bu grupta kayıt yok.", "No messages in this group."),
            "caption",
          ),
        );
      if (rows.length)
        tickets.append(
          el(
            "p",
            {
              review: t(
                "Başarısız ve süresi dolan iletileri ayırın. Gecikme veya belirsizlik varsa sağlayıcı kanıtını kontrol edin, yeniden göndermeyin.",
                "Separate failures from expired messages. For delays or unknown outcomes, check provider evidence without resending.",
              ),
              waiting: t(
                "Planlı iletilerin zamanı henüz gelmemiş olabilir. Kuyruk büyüyorsa uygulama duraklatmasını, limitleri ve işçi sağlığını kontrol edin.",
                "Scheduled messages may not yet be due. If this queue grows, check the application pause, limits and worker health.",
              ),
              submitted: t(
                "Sağlayıcı iletiyi kabul etti. Teslim için geri bildirim akışını ve ilgili mesajın zaman çizelgesini kontrol edin.",
                "The provider accepted the message. Check the feedback feed and message timeline for delivery.",
              ),
            }[key],
            "caption",
          ),
        );
      for (const r of rows)
        tickets.append(
          box(
            "row queue-line",
            el("strong", r.profile),
            el("span", stateText(r.state), "pill"),
            el("b", String(r.count)),
            el(
              "small",
              t(
                "Son değişiklikten beri en uzun süre · ",
                "Longest since last change · ",
              ) + duration(r.seconds),
            ),
          ),
        );
    };
    for (const [key, name, states] of groups) {
      const count = d.ages.reduce(
        (sum, r) => sum + (states.includes(r.state) ? r.count : 0),
        0,
      );
      const tab = button(name, () => inspect(key));
      tab.dataset.key = key;
      tab.append(el("b", String(count)));
      lanes.append(tab);
    }
    inspect(
      groups.find((g) => d.ages.some((r) => g[2].includes(r.state)))?.[0] ??
        "review",
    );
    queue.append(
      lanes,
      tickets,
      el(
        "small",
        t(
          "Seçili dönemde kabul edilen iletiler, gönderici profiline göre gruplanır.",
          "Grouped by sender profile for admissions in this period.",
        ),
      ),
    );
    root.append(queue);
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
    let decimal = (abs % 1000000n).toString().padStart(6, "0");
    while (decimal.endsWith("0")) decimal = decimal.slice(0, -1);
    return (
      (n < 0n ? "−" : "") +
      (abs / 1000000n).toLocaleString(english ? "en" : "tr") +
      (decimal ? t(",", ".") + decimal : "")
    );
  }
  function financeSummary(root, d, bills, costs, entries) {
    const missing = d.costs.length - bills.length;
    const issues = bills.filter((v) => v.difference !== "0").length;
    root.append(
      metrics([
        [
          t("Ücretli deneme", "Billable attempts"),
          d.costs.reduce((n, v) => n + v.attempts, 0),
        ],
        [t("Eşleşen", "Matched"), bills.length - issues],
        [t("Farklı", "Discrepancies"), issues],
        [t("Fatura eksik", "Missing invoices"), missing],
      ]),
    );
    if (d.costs.length) {
      const filters = box("tools finance-filter");
      const empty = el(
        "p",
        t(
          "Bu filtreye uyan para birimi yok.",
          "No currency matches this filter.",
        ),
        "empty",
      );
      empty.hidden = true;
      const states = [
        [t("Tümü", "All"), () => true],
        [
          t("Fark var", "Discrepancy"),
          (v) => v.invoiced != null && v.difference !== "0",
        ],
        [t("Fatura yok", "No invoice"), (v) => v.invoiced == null],
        [t("Eşleşti", "Matched"), (v) => v.difference === "0"],
      ];
      for (const [name, match] of states) {
        const choice = button(name, () => {
          for (const b of filters.children)
            b.setAttribute("aria-pressed", String(b === choice));
          d.costs.forEach((v, i) => (entries.children[i].hidden = !match(v)));
          empty.hidden = d.costs.some(match);
        });
        choice.setAttribute(
          "aria-pressed",
          String(filters.childElementCount === 0),
        );
        filters.append(choice);
      }
      costs.append(filters, empty);
      appendExport(d, costs);
    }
  }
  function appendExport(d, costs) {
    const exportRows = button(t("CSV indir", "Download CSV"), () => {
      const lines = [
        "scope,from_utc,until_exclusive_utc,currency,attempts,estimated_micros,held_micros,invoiced_micros,adjustment_micros,difference_micros,invoice_revision",
      ];
      for (const v of d.costs)
        lines.push(
          [
            user.scope,
            d.start,
            d.end,
            v.currency,
            v.attempts,
            v.debit,
            v.held,
            v.invoiced,
            v.adjustment,
            v.difference,
            v.revision,
          ]
            .map(csvCell)
            .join(","),
        );
      const url = URL.createObjectURL(
        new Blob([lines.join("\r\n") + "\r\n"], {
          type: "text/csv;charset=utf-8",
        }),
      );
      const a = el("a");
      a.href = url;
      a.download =
        "hodeconnect-" +
        user.project +
        "-" +
        user.app +
        "-" +
        user.environment +
        "-" +
        d.start.slice(0, 10) +
        "-" +
        d.end.slice(0, 10) +
        ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    costs.append(
      box(
        "row",
        el(
          "small",
          t(
            "CSV tüm para birimlerini mikro birimlerle içerir.",
            "CSV includes all currencies in micro-units.",
          ),
        ),
        exportRows,
      ),
    );
  }
  function appendCosts(root, d, finance) {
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
    const entries = box("stack currency-list");
    const bills = d.costs.filter((v) => v.invoiced != null);
    if (finance) financeSummary(root, d, bills, costs, entries);
    for (const v of d.costs) {
      const reconciliation =
        v.difference === "0"
          ? t("Tutarlar eşleşiyor", "Reconciled")
          : t("Farkı inceleyin", "Review difference");
      const bill = box(
        "stack invoice",
        box(
          "row",
          el("h3", v.currency),
          el(
            "small",
            t("Fatura sürümü · ", "Invoice revision · ") + (v.revision ?? "—"),
          ),
          el(
            "span",
            v.invoiced == null
              ? t("Fatura bekleniyor", "Awaiting invoice")
              : reconciliation,
            v.invoiced == null || v.difference !== "0"
              ? "pill review"
              : "pill active",
          ),
        ),
        metrics([
          [t("Ücretli deneme", "Billable attempts"), v.attempts],
          [t("Tahmin", "Estimate"), amount(v.debit)],
          [t("Rezerve", "Held"), amount(v.held)],
          [t("Fatura", "Invoice"), amount(v.invoiced)],
          [t("Düzeltme", "Adjustment"), amount(v.adjustment)],
          [t("Fark", "Difference"), amount(v.difference)],
        ]),
      );
      if (v.invoiced != null && v.difference !== "0")
        bill.append(
          el(
            "p",
            t(
              "Dönem, fatura sürümü ve düzeltmeyi kontrol edin. Rezerve tutar kesinleşen maliyete dahil değildir.",
              "Check dates, invoice revision and adjustment. Held funds are excluded from settled costs.",
            ),
            "attention",
          ),
        );
      entries.append(bill);
    }
    costs.append(entries);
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
    const guide = box(
      "guide lookup-help",
      el(
        "strong",
        t("Kimliği nerede bulabilirim?", "Where can I find the ID?"),
      ),
      el(
        "p",
        t(
          "Gönderim yanıtındaki id alanını kullanın. CC ve BCC kopyalarını kendi kimlikleriyle takip edin. Alıcı veya içerikle arama yapılmaz.",
          "Use the id from the submission response. Use each copy’s own ID for CC and BCC. Recipient and content search are unavailable.",
        ),
      ),
    );
    id.addEventListener("input", () => {
      guide.hidden = false;
      notice("");
    });
    const lookup = async () => {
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
      guide.hidden = true;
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
      tools.append(button(t("Durumu yenile", "Refresh status"), lookup));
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
      const events = box("timeline");
      for (const e of timeline)
        events.append(
          box(
            "evidence",
            el("strong", stateText(e.kind)),
            box(
              "facts",
              fact(t("Olay", "Event"), utc(e.occurred_at)),
              fact(t("Alınma", "Received"), utc(e.received_at)),
            ),
            ...(e.occurred_at &&
            e.received_at &&
            Date.parse(e.received_at) >= Date.parse(e.occurred_at)
              ? [
                  el(
                    "small",
                    t("Gecikme · ", "Lag · ") +
                      duration(
                        (Date.parse(e.received_at) -
                          Date.parse(e.occurred_at)) /
                          1000,
                      ),
                  ),
                ]
              : []),
          ),
        );
      result.append(events);
    };
    const submit = button(t("Durumu getir", "Find status"), lookup, "primary");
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
      guide,
      result,
    );
  }
  function controlTitle(c) {
    if (c.stopped) return t("Erişim durduruldu", "Access stopped");
    if (c.head && !c.head.matches)
      return t("Kayıt farklı", "Registry mismatch");
    if (c.head && Date.parse(c.head.expires) <= Date.now())
      return t("Bağ süresi doldu", "Binding expired");
    if (c.head?.mode === "check") return t("Kontrol kipi", "Check only");
    if (c.paused) return t("Duraklatıldı", "Paused");
    return c.enabled
      ? t("Kayıtta etkin", "Registry enabled")
      : t("Yapılandırmada kapalı", "Disabled in configuration");
  }
  function credentialHint(valid, soon) {
    if (!valid.length)
      return t(
        "Geçerli anahtar bulunmuyor. Erişim sorumlusuyla görüşün.",
        "No valid credentials. Contact the access owner.",
      );
    if (soon.length)
      return t(
        "Süre dolmadan yeni anahtarı doğrulayın ve eski erişimi kaldırın.",
        "Verify replacement credentials before expiry, then revoke the old ones.",
      );
    return t("Yaklaşan anahtar bitişi yok.", "No imminent credential expiry.");
  }
  function summarizeKeys(c, credentials) {
    const now = Date.now(),
      valid = c.keys.filter(
        (k) =>
          !c.stopped &&
          !k.revoked &&
          Date.parse(k.expiresAt) > now &&
          (!c.head ||
            (c.head.matches &&
              c.head.mode === "active" &&
              c.enabled &&
              Date.parse(c.head.expires) > now &&
              c.peers.some(
                (p) =>
                  p.key === k.id &&
                  !p.revoked &&
                  (!p.until || Date.parse(p.until) > now),
              ))),
      );
    const soon = valid.filter((k) => {
      const peer = c.peers?.find((p) => p.key === k.id && !p.revoked);
      return [k.expiresAt, c.head?.expires, peer?.until].some(
        (date) => date && Date.parse(date) <= now + 86400000,
      );
    });
    credentials.append(
      box(
        "card",
        el("h2", t("Erişim özeti", "Access summary")),
        metrics([
          [t("Geçerli anahtar", "Valid credentials"), valid.length],
          [t("24 saat içinde dolacak", "Expire within 24h"), soon.length],
          [
            t("İptal edilmiş", "Revoked"),
            c.keys.filter((k) => k.revoked).length,
          ],
        ]),
        el(
          "p",
          credentialHint(valid, soon),
          !valid.length || soon.length ? "attention" : "hint",
        ),
      ),
    );
  }
  function controlPanel(c, onStatus) {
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
          el("h2", controlTitle(c)),
          el(
            "span",
            (onStatus ? t("Sürüm ", "Revision ") : user.environment + " · r") +
              c.revision,
            "tag",
          ),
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
          fact(
            t("Temel bağlantı", "Base connection"),
            c.head?.route ?? user.provider,
          ),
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
    return panel;
  }
  async function controls(onStatus) {
    const c = await command("controls");
    const panel = controlPanel(c, onStatus);
    const overview = panel.lastElementChild;
    const credentials = box("stack");
    summarizeKeys(c, credentials);
    function action(name, label, info, key) {
      const section = {
        probe: "connection",
        revoke: "keys",
        certificate: "certificates",
      }[name];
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
            if (name === "stop" && (!e.status || e.status >= 500)) {
              e.stop = true;
              throw e;
            }
            if (e.status === 409) {
              await navigate("controls", false, false, section);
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
          await navigate("controls", false, false, section);
          notice(t("İşlem kaydedildi.", "Change recorded."));
        },
        name === "probe" ? "primary" : "danger",
      );
      if (key)
        control.setAttribute("aria-label", label + " · " + key.slice(0, 12));
      if (name === "stop") control.dataset.stop = "true";
      if (name === "pause") control.dataset.pause = "true";
      if (user.readonly && name !== "stop") control.disabled = true;
      return control;
    }
    if (typeof onStatus === "function") {
      onStatus(c, action, overview, credentials);
      if (!c.stopped)
        panel.append(
          action(
            "stop",
            t("Tüm erişimi durdur", "Stop all access"),
            t(
              "Bu ortamdaki tüm anahtarlar iptal edilir. Durum okumaları ve gönderim kapanır. İleti geri çağrılamaz. Yeniden açma yeni kimlik ve bağımsız inceleme gerektirir.",
              "Revokes all keys for this environment and stops status reads and sending. Sent messages cannot be recalled. Reopening requires a new identity and independent review.",
            ),
          ),
        );
    }
    if (!c.stopped && !c.paused && c.enabled)
      panel.append(
        action(
          "pause",
          t("Gönderimi duraklat", "Pause sending"),
          t(
            "Yeni kabul ve gönderim durur. Devam için bağımsız kontrol gerekir.",
            "Stops admissions and dispatch. Independent review is required for resume.",
          ),
        ),
      );
    if (c.paused && !c.stopped)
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
    const keyList = box("card");
    credentials.append(keyList);
    panel.append(credentials);
    keyList.append(
      el("h2", t("Uygulama anahtarları", "Application credentials")),
      el(
        "p",
        t(
          "Anahtar iptali yalnız seçilen kimliği etkiler. Duraklatma gönderimi, tam durdurma tüm ürün erişimini kapatır.",
          "Revocation affects one credential. Pause blocks sending. Stop all access blocks every product operation.",
        ),
        "caption",
      ),
    );
    function writers(key) {
      return key.scopes.includes("messages.write") && key.apiVersion === 2
        ? (key.profiles?.join(", ") ?? t("Tüm profiller", "All profiles"))
        : "";
    }
    function credentialAction(key) {
      if (key.revoked) return el("b", t("İptal edildi", "Revoked"));
      if (Date.parse(key.expiresAt) <= Date.now())
        return el("b", t("Süresi doldu", "Expired"));
      return action(
        "revoke",
        t("Yetkiyi kaldır", "Revoke"),
        [key.scopes.join(", "), writers(key)].filter(Boolean).join(" · ") +
          " · " +
          key.id.slice(0, 12) +
          t(" · Geri alınamaz", " · Irreversible"),
        key.id,
      );
    }
    for (const key of c.keys) {
      keyList.append(
        box(
          "row credential",
          box(
            "stack",
            el("strong", key.scopes.join(", ")),
            el("small", writers(key)),
            el(
              "small",
              key.id.slice(0, 12) +
                t(" · Bitiş ", " · Expires ") +
                utc(key.expiresAt),
            ),
          ),
          credentialAction(key),
        ),
      );
      keyList.lastElementChild.dataset.key = key.id;
    }
    return panel;
  }
  return { report, finance: () => report(reportDays, true), controls, find };
}
