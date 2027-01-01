import { providerWorkspace } from "./providers.js";
// All mutations use the existing session, operation receipt and reauthentication flow.
function certificateState(peer, now) {
  if (peer.certificateRevoked) return "revoked";
  const v = peer.validity;
  if (!v) return "unknown";
  if (Date.parse(v.issued) > now) return "future";
  if (Date.parse(v.expires) <= now) return "expired";
  return Date.parse(v.renewAt) <= now ? "renew" : "valid";
}
function validNow(peer, now) {
  return ["valid", "renew", "unknown"].includes(certificateState(peer, now));
}
// Installed inventory can include rotation spares. Only the current
// signed pairs qualify for live access. The local demo has no signed head.
const commercialRights = [
  "messages.write",
  "messages.read",
  "messages.cancel",
  "events.read",
];
export function effectiveRights(
  status,
  now,
  local = false,
  commercial = false,
) {
  const head = status.head;
  const current = head
    ? head.matches &&
      head.mode === "active" &&
      head.unexpired === true &&
      Date.parse(head.expires) > now
    : local && !status.peers.length;
  if (!status.enabled || status.stopped || !current) return new Set();
  const active = new Set(
    status.keys
      .filter(
        (key) =>
          !key.revoked &&
          !key.notificationRelay &&
          Date.parse(key.expiresAt) > now &&
          (!status.head ||
            status.peers.some(
              (peer) =>
                peer.key === key.id &&
                !peer.until &&
                !peer.revoked &&
                validNow(peer, now),
            )),
      )
      .flatMap((key) => key.scopes)
      .filter((scope) => !status.paused || scope !== "messages.write"),
  );
  if (commercial && commercialRights.some((right) => !active.has(right)))
    active.delete("messages.write");
  return active;
}
function keyState(key, delta) {
  if (key.revoked) return "revoked";
  if (delta <= 0) return "expired";
  return delta < 7 * 86400000 ? "soon" : "valid";
}
export async function applications(ui, user, controls, navigate, appView) {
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
  let status, act, overview, credentials;
  const panel = user.management
    ? null
    : await controls((info, action, infoCard, keys) => {
        status = info;
        act = action;
        overview = infoCard;
        credentials = keys;
      });

  const showList =
    (user.management || appView === "list") && user.role === "admin";
  let data;
  try {
    data = await command("applicationStatus", { currentOnly: !showList });
  } catch (error) {
    if (!panel || (error.status && error.status < 500)) throw error;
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
  let inv = data.inventory;
  const normalize = (value) =>
    value.trim().toLowerCase().replaceAll("ı", "i").replaceAll("\u0307", "");
  const remember = (section) => {
    ui.rememberSection(section);
    globalThis.history.replaceState(
      { name: "controls", appView: section },
      "",
      "/?view=applications&section=" + encodeURIComponent(section),
    );
  };
  const root = box("stack applications");
  const phases = {
    stale: t("Kurulum değişti · inceleyin", "Setup changed · review"),
    draft: t("Taslak", "Draft"),
    closed: t("Kapalı · kurulum bekliyor", "Closed · awaiting setup"),
    requested: t("Yayın bekliyor", "Pending publication"),
  };
  const admin =
    user.role === "admin" &&
    !user.readonly &&
    (user.management || !!inv.tariff);
  const h = (text) => el("h2", text);
  const hint = (text) => el("p", text, "caption");
  const fact = (label, value) =>
    box("fact", el("small", label), el("b", value));
  const tr = t(true, false);
  const format = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  });
  const time = (v) => format.format(new Date(v)) + " UTC";
  const routeName = (id) =>
    ({
      sink: t("Yerel test", "Local test"),
      "sink-secondary": t("İkinci yerel test", "Secondary local test"),
      "ses-production": t("Amazon SES · üretim", "Amazon SES · production"),
      "ses-canary": t(
        "Amazon SES · sınırlı gönderim",
        "Amazon SES · limited rollout",
      ),
      "ses-simulator": t("Amazon SES · simülatör", "Amazon SES · simulator"),
      "ses-sandbox": "Amazon SES · sandbox",
      "ses-test": "Amazon SES · test",
    })[id] ?? id;
  const rights = {
    "messages.write": t("E-posta gönder", "Send email"),
    "messages.read": t("Mesaj durumunu oku", "Read message status"),
    "messages.cancel": t(
      "Bekleyen mesajı iptal et",
      "Cancel a pending message",
    ),
    "events.read": t("Teslimat olaylarını oku", "Read delivery events"),
    "templates.manage": t("Şablonları yönet", "Manage templates"),
  };
  const commercialHint = t(
    "Ticari e-posta için ayrı uygulama ve gönderici alan adı kullanın. Ürün izni doğrular ve her alıcı için tek tıkla ayrılma bağlantısı sağlar. Gönderme, durum, iptal ve olay okuma yetkileri birlikte gerekir.",
    "Use a separate application and sender domain for commercial mail. The product checks consent and supplies a one-click link per recipient. Send, status, cancellation and event access are all required.",
  );
  const deliveryClasses = {
    marketing: t("Ticari · tek alıcı", "Commercial · single recipient"),
    notification: t("Bildirim", "Notification"),
    transactional: t("İşlemsel", "Transactional"),
    identity: t("Kimlik doğrulama", "Authentication"),
  };
  const senderSummary = (x) => x.address + " · " + deliveryClasses[x.class];
  const env = user.environment;
  const environment = () =>
    el(
      "span",
      {
        production: t("⚠ Üretim", "⚠ Production"),
        staging: t("Ön üretim", "Staging"),
        development: t("Geliştirme", "Development"),
      }[env] ?? env,
      env === "production" ? "tag stale" : "tag",
    );
  const listTitle = t("Uygulamalar", "Applications");
  const heading = box("row", el("h1", listTitle));
  addActions();
  function addActions() {
    const actions = box("app-actions");
    if (user.role === "admin") {
      if (!user.management)
        actions.append(
          button(
            showList
              ? t("Seçili uygulamaya dön", "Back to selected app")
              : t("Uygulama listesi", "Application list"),
            () =>
              navigate("controls", true, false, showList ? undefined : "list"),
          ),
        );
      if (admin && data.create)
        actions.append(
          button(
            t("+ Yeni uygulama", "+ New application"),
            () => wizard(null, false),
            "primary",
          ),
        );
    }
    heading.append(actions);
  }
  root.append(heading);
  const head = status?.head;
  const publicationLocked = user.commercial && head && head.unexpired !== false;
  const publicationHold = ui.errorMessage({
    status: 423,
    field: "publication",
  });
  function guardEdit(button, parent, id) {
    if (!publicationLocked) return;
    button.setAttribute("aria-disabled", "true");
    const reason = hint(publicationHold);
    reason.id = id;
    button.setAttribute("aria-describedby", id);
    parent.append(reason);
  }
  // Preserve all six digits on the round trip, including at the largest allowed limit.
  const dollars = (micros) => {
    const digits = String(micros).padStart(7, "0");
    let fraction = digits.slice(-6);
    while (fraction.endsWith("0")) fraction = fraction.slice(0, -1);
    const separator = tr ? "," : ".";
    return digits.slice(0, -6) + (fraction ? separator + fraction : "");
  };
  const budget = (s) =>
    s.apiVersion === 2
      ? box(
          "card",
          el(
            "strong",
            t("İşletme kotası isteğe bağlı", "Optional business quotas"),
          ),
          el(
            "p",
            t(
              "Kullanım ekranından yönetilir. Kurulumda otomatik sınır eklenmez.",
              "Manage in Usage. Setup adds no automatic cap.",
            ),
          ),
        )
      : box(
          "app-grid",
          fact(t("Alıcı / saniye", "Recipients / second"), s.second),
          fact(t("Alıcı / 24 saat", "Recipients / 24 hours"), s.day),
          fact(
            t("Aylık bütçe", "Monthly budget"),
            dollars(s.monthlyMicros) + " USD",
          ),
        );
  const grantName = (g) =>
    [g.key + " v" + g.version, g.locale, g.sender].join(" · ");
  const grant = (g) => {
    const parts = g.id.split("/");
    const text = box(
      "app-grant",
      el("strong", grantName(g)),
      el(
        "small",
        [
          g.brand,
          parts[4] + " v" + parts[5],
          g.copies
            ? t("CC/BCC uygun", "CC/BCC allowed")
            : t("Tek alıcı", "Single recipient"),
        ].join(" · "),
      ),
      el("small", t("Alanlar · ", "Fields · ") + g.parameters.join(", ")),
    );
    if (g.example) text.append(el("span", g.example));
    return text;
  };

  if (showList) {
    remember("list");
    renderList();
  } else {
    await renderDetails();
  }
  return root;

  function searchRows(rows, label, options, category) {
    const input = el("input");
    input.type = "search";
    input.placeholder = label;
    input.setAttribute("aria-label", label);
    const total = el("small");
    total.setAttribute("role", "status");
    const picker = select([["", t("Tümü", "All")], ...options], category);
    function filter() {
      let count = 0;
      for (const row of rows) {
        row.hidden = !!(
          (picker.value && row.dataset.group !== picker.value) ||
          !normalize(row.textContent).includes(normalize(input.value))
        );
        if (!row.hidden) count++;
      }
      total.textContent = count
        ? count + " / " + rows.length
        : t("Eşleşme yok", "No matches");
    }
    input.oninput = picker.onchange = filter;
    filter();
    rows[0].before(box("fleet-tools", input, picker, total));
  }
  function filterTemplates(target, rows) {
    if (rows.length < 2) return;
    const search = el("input");
    search.type = "search";
    search.placeholder = t(
      "Şablon, marka, dil veya gönderici ara",
      "Search template, brand, locale or sender",
    );
    search.setAttribute("aria-label", search.placeholder);
    const empty = hint(t("Eşleşen şablon yok.", "No matching templates."));
    empty.setAttribute("role", "status");
    empty.hidden = true;
    const texts = rows.map((row) => normalize(row.textContent));
    search.oninput = () => {
      const value = normalize(search.value);
      rows.forEach(
        (row, i) =>
          (row.hidden =
            !texts[i].includes(value) && !row.querySelector("input:checked")),
      );
      empty.hidden = rows.some((row) => !row.hidden);
    };
    search.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) e.preventDefault();
    };
    target.insertBefore(search, rows[0]);
    search.after(empty);
  }
  async function editInstalled(refresh) {
    if (publicationLocked) {
      notice(publicationHold, true);
      return;
    }
    const page = await command("applicationStatus", {
      currentOnly: true,
    });
    if (
      (user.commercial &&
        (await command("controls")).head?.unexpired !== head?.unexpired) ||
      page.controlRevision !== status.revision ||
      page.generation !== head?.generation
    ) {
      await refresh();
      notice(
        t("Durum değişti. Yeniden inceleyin.", "Status changed. Review again."),
        true,
      );
      return;
    }
    if (head?.requested && !page.effective) {
      notice(
        t(
          "İmzalı ayarlar arşivde doğrulanamadı. Yayın kaydını inceleyin.",
          "Signed settings could not be verified in the archive. Review the publication.",
        ),
        true,
      );
      return;
    }
    data = page;
    inv = page.inventory;
    wizard(page.items[0], true);
  }
  function refreshDeadline(now) {
    const timestamps = [
      head?.expires,
      data.preview?.until,
      ...status.checks.flatMap((x) => [
        x.deadline,
        Date.parse(x.completed) + 600000,
      ]),
      ...status.keys.map((x) => x.expiresAt),
      ...status.peers.flatMap((x) => [
        x.until,
        x.validity?.issued,
        x.validity?.expires,
      ]),
    ]
      .map((x) => (typeof x === "number" ? x : Date.parse(x)))
      .filter((x) => x > now);
    return Math.min(now + 30000, ...timestamps);
  }
  function renderDetails() {
    const credentialLabel = (id) => {
      const key = status.keys.find((k) => k.id === id);
      let use = "";
      if (key?.notificationRelay)
        use = t("Bildirim işçisi", "Notification relay");
      else if (key?.batch) use = t("Toplu gönderim", "Batch submission");
      else if (key?.scopes.includes("events.read"))
        use = t("Ürün okuyucusu", "Product reader");
      return [id.slice(0, 12), use].filter(Boolean).join(" · ");
    };
    if (!panel || !status) return renderList();
    const detail = box("stack");
    root.append(detail);
    const now = Date.now();
    const current =
      head &&
      status.enabled &&
      head.unexpired === true &&
      head.matches &&
      Date.parse(head.expires) > now &&
      !status.stopped;
    function localLabel() {
      return user.commercial
        ? t(
            "Yerel taşıma · deneme gönderimi kapalı",
            "Local transport · test sends disabled",
          )
        : t("Yerel test etkin", "Local test enabled");
    }
    function publicationLabel() {
      if (status.stopped) return t("Erişim durduruldu", "Access stopped");
      if (status.paused) return t("Duraklatıldı", "Paused");
      if (!status.enabled)
        return t("Yapılandırmada kapalı", "Disabled in configuration");
      if (!head)
        return user.provider === "sink" &&
          env === "development" &&
          !status.peers.length
          ? localLabel()
          : t("İmzalı yapılandırma yok", "No signed configuration");
      if (!head.matches)
        return t("Yapılandırma eşleşmiyor", "Configuration mismatch");
      if (!current)
        return t("Yapılandırmanın süresi doldu", "Configuration expired");
      return head.mode === "check"
        ? t("Yalnız bağlantı denetimi", "Connection checks only")
        : t("Etkin politika", "Active policy");
    }
    const publication = publicationLabel();
    const selected = data.items.find((x) => x.scope === user.scope);
    function summaryCard() {
      const summary = box("card app-summary");
      const scopeText = el("small", undefined, "mono");
      for (const [i, part] of user.scope.split("/").entries()) {
        if (i) scopeText.append("/", el("wbr"));
        scopeText.append(part);
      }
      const identity = box(
        "app-identity",
        el("span", (user.project[0] + user.app[0]).toUpperCase(), "app-mark"),
        box(
          "app-name",
          box("app-actions", h(user.project + " / " + user.app), environment()),
          scopeText,
        ),
      );
      identity.querySelector(".app-mark").setAttribute("aria-hidden", "true");
      const tools = box(
        "app-actions",
        button(t("Bağlantı ayrıntıları", "Connection details"), () =>
          tab("connection", true),
        ),
      );
      if (admin) {
        const edit = button(t("Ayarları düzenle", "Edit settings"), () =>
          editInstalled(refresh),
        );
        tools.append(edit);
        guardEdit(edit, tools, "settings-hold");
      }
      const stop = panel.querySelector("[data-stop]");
      if (stop) {
        const danger = box("app-risk", stop);
        danger.title = t(
          "Uygulamanın tüm API erişimini kapatır.",
          "Stops all API access for this application.",
        );
        tools.append(danger);
      }
      const snapshot = el("strong", publication, "app-policy");
      snapshot.setAttribute("role", "status");
      const noBinding =
        user.provider === "sink"
          ? t("Gerçek e-posta gönderilmez.", "No real email is sent.")
          : t(
              "Ürün erişimi için imzalı yapılandırma gerekir.",
              "Product access requires a signed configuration.",
            );
      const summaryStatus = box(
        "app-state",
        snapshot,
        hint(
          head
            ? t("Temel bağlantı · ", "Base connection · ") +
                routeName(head.route) +
                " · " +
                t("Sürüm ", "Version ") +
                head.revision +
                " · " +
                t("Nesil ", "Generation ") +
                head.generation +
                " · " +
                t("Bitiş ", "Expires ") +
                time(head.expires)
            : noBinding,
        ),
      );

      return { summary, snapshot, summaryStatus, identity, tools };
    }
    const { summary, snapshot, summaryStatus, identity, tools } = summaryCard();
    let activeSection = appView;
    const refresh = () => navigate("controls", false, false, activeSection);
    summary.append(
      box("row", identity, tools),
      box(
        "row app-snapshot",
        summaryStatus,
        box(
          "app-actions",
          el("small", t("Veri anı · ", "As of · ") + time(now)),
          button(t("Yenile", "Refresh"), refresh),
        ),
      ),
    );
    detail.append(summary);
    const probeHelp = box(
      "stack",
      hint(
        t(
          "Denetimi açtıktan sonra iki dakika içinde ürün sunucusunda ilgili kimlikle şu komutu çalıştırın. Sonucu görmek için durumu yenileyin. E-posta gönderilmez.",
          "After opening a check, run this command on the product server with the selected identity within two minutes. Refresh to see the result. No email is sent.",
        ),
      ),
      el("code", "pnpm mail:check --probe", "app-command"),
    );
    const checks = box(
      "card",
      h(t("Ürün bağlantısı", "Product connection")),
      button(t("Durumu yenile", "Refresh status"), () =>
        navigate("controls", false, false, "connection"),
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
    function populateChecks() {
      if (!current)
        checks.append(
          el(
            "p",
            !head
              ? t(
                  "Önce operatörün imzalı kontrol yapılandırmasını yüklemesi gerekir.",
                  "An operator must install a signed check configuration first.",
                )
              : publication,
            "attention",
          ),
        );
      let eligible = false;
      const seen = new Set();
      for (const peer of status.peers) {
        const key = status.keys.find((k) => k.id === peer.key);
        function addCertificate() {
          if (seen.has(peer.certificate)) return;
          seen.add(peer.certificate);
          const card = box(
            "stack",
            el("code", peer.certificate.slice(0, 16)),
            hint(
              peer.until || head?.expires
                ? t("Kimlik bağı bitişi · ", "Binding expiry · ") +
                    time(peer.until ?? head.expires)
                : t("Süre bilinmiyor", "Expiry unknown"),
            ),
          );
          if (peer.validity) {
            const v = peer.validity;
            card.append(
              hint(t("Başlangıç", "Issued") + " · " + time(v.issued)),
              hint(
                t("Yenileme hedefi", "Renewal target") +
                  " · " +
                  time(v.renewAt),
              ),
              hint(
                t("Sertifika bitişi", "Certificate expiry") +
                  " · " +
                  time(v.expires),
              ),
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
          if (peer.certificateRevoked)
            card.append(el("strong", t("İptal edildi", "Revoked")));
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
                  peer.certificate.slice(0, 16) +
                  (user.commercial
                    ? t(
                        " · Son durum, iptal veya olay okuyucusu kaybolursa ticari kuyruk bekler. Tanığı uzlaştırıp API ve işçiyi yeniden başlatın.",
                        " · Losing the last status, cancellation or event reader holds the commercial queue. Reconcile the witness and restart API and worker.",
                      )
                    : ""),
                peer.certificate,
              ),
            );
          card.classList.add("certificate-record");
          const state = certificateState(peer, now);
          const badge = {
            revoked: t("İptal", "Revoked"),
            unknown: t("Doğrulanmadı", "Unverified"),
            future: t("Henüz geçerli değil", "Not yet valid"),
            expired: t("Süresi doldu", "Expired"),
            renew: t("Yenileme zamanı", "Renewal due"),
            valid: t("Süresi geçerli", "In date"),
          };
          const linked = status.peers.filter(
            (x) => x.certificate === peer.certificate,
          );
          const extra = el("details");
          extra.append(
            el(
              "summary",
              t(
                "Parmak izi ve bağlı anahtarlar",
                "Fingerprint and linked keys",
              ) +
                " · " +
                linked.length,
            ),
            el("code", peer.certificate),
            ...linked.map((x) =>
              hint(
                credentialLabel(x.key) +
                  " · " +
                  (x.revoked ? t("İptal", "Revoked") : t("Bağlı", "Linked")),
              ),
            ),
          );
          card.firstChild.after(
            el(
              "span",
              badge[state],
              state === "valid" ? "pill active" : "pill review",
            ),
            extra,
          );
          certificates.append(card);
        }
        addCertificate();
        function addCheck() {
          if (
            current &&
            !peer.until &&
            validNow(peer, now) &&
            !peer.revoked &&
            key &&
            (head.requested || !key.scopes.includes("messages.write")) &&
            !key.revoked &&
            Date.parse(key.expiresAt) > now
          ) {
            eligible = true;
            const last = status.checks.find(
              (x) =>
                Date.parse(x.deadline) > now &&
                (!x.completed ||
                  x.credential === key.id ||
                  Date.parse(x.completed) + 5000 > now),
            );
            if (last) {
              const next =
                last.completed && last.credential !== key.id
                  ? new Date(
                      Math.min(
                        Date.parse(last.deadline),
                        Date.parse(last.completed) + 5000,
                      ),
                    ).toISOString()
                  : last.deadline;
              checks.append(
                hint(
                  credentialLabel(key.id) +
                    " · " +
                    t("Sonraki denetim", "Next check") +
                    " · " +
                    time(next),
                ),
              );
              return;
            }
            checks.append(
              act(
                "probe",
                t("Bağlantıyı denetle", "Check connection") +
                  " · " +
                  "v" +
                  (key.apiVersion ?? 1) +
                  " · " +
                  [key.scopes.join(", "), key.profiles?.join(", ")]
                    .filter(Boolean)
                    .join(" · ") +
                  " · " +
                  credentialLabel(key.id),
                t(
                  "Seçili kimlik için tek kullanımlık denetim açılır. Sonucu görmek için durumu yenileyin.",
                  "Opens a single-use check for this identity. Refresh status to see the result.",
                ),
                key.id,
              ),
            );
          }
        }
        addCheck();
      }
      if (!seen.size)
        certificates.append(
          hint(t("Kayıtlı sertifika yok.", "No registered certificate.")),
          hint(
            user.provider === "sink"
              ? t(
                  "Yerel denemede ürün sertifikası gerekmez.",
                  "Local rehearsal needs no product certificate.",
                )
              : t(
                  "Bağlantı kurmadan önce istemci sertifikasını ve API anahtarını kurulum talebinde eşleştirin.",
                  "Bind the client certificate and API key in the setup request before connecting.",
                ),
          ),
        );
      if (current && !eligible)
        checks.append(
          hint(
            t(
              "Uygun kimlik bulunamadı. Sertifika, yetki ve yayın talebini inceleyin.",
              "No eligible identity. Review the certificate, rights and release request.",
            ),
          ),
        );
      if (current) checks.append(probeHelp);
      else {
        const guide = el("details");
        guide.append(
          el(
            "summary",
            t("Kurulumdan sonra nasıl denetlenir?", "How to check after setup"),
          ),
          probeHelp,
        );
        checks.append(guide);
      }
      return seen.size;
    }
    const certificateCount = populateChecks();
    function recentChecks() {
      const seenChecks = new Set();
      let latestCheck;
      for (const item of status.checks) {
        const live =
          current &&
          head.generation === item.generation &&
          status.peers.some(
            (p) =>
              p.key === item.credential &&
              p.certificate === item.certificate &&
              !p.revoked &&
              (!p.until || Date.parse(p.until) > now) &&
              validNow(p, now),
          ) &&
          status.keys.some(
            (k) =>
              k.id === item.credential &&
              !k.revoked &&
              Date.parse(k.expiresAt) > now,
          );
        const old =
          seenChecks.has(item.credential) ||
          (item.completed && Date.parse(item.completed) + 600000 <= now);
        seenChecks.add(item.credential);
        let result = t("Yanıt bekleniyor", "Awaiting response");
        if (old) result = t("Geçmiş denetim", "Historical check");
        else if (!live) result = t("Tekrar doğrulayın", "Verify again");
        else if (item.completed)
          result = t("Bağlantı doğrulandı", "Connection verified");
        else if (Date.parse(item.deadline) <= now)
          result = t("Yanıt alınamadı", "No response");
        latestCheck ??= result;
        checks.append(
          box(
            "stack",
            el("strong", result + " · " + credentialLabel(item.credential)),
            hint(item.id + " · " + time(item.completed ?? item.deadline)),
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

      return latestCheck;
    }
    const latestCheck = recentChecks();
    function historyRows() {
      const events = [];
      const addEvent = (stamp, label, description) => {
        const when = el("time", time(stamp));
        when.dateTime = stamp;
        const row = box(
          "app-record",
          box("app-grant", el("strong", label), el("small", description)),
          when,
        );
        events.push({ stamp, row });
      };
      for (const item of status.recent)
        addEvent(
          item.recorded,
          {
            pause: t("Gönderim duraklatıldı", "Sending paused"),
            resume: t("Gönderim sürdürüldü", "Sending resumed"),
            revoke: status.peers.some(
              (p) => p.certificate === item.credential_id,
            )
              ? t("Sertifika iptal edildi", "Certificate revoked")
              : t("Kimlik iptal edildi", "Identity revoked"),
            stop: t("Tüm erişim durduruldu", "All access stopped"),
            certificate: t("Sertifika iptal edildi", "Certificate revoked"),
          }[item.action] ?? item.action,
          [
            item.ticket,
            "r" + item.revision,
            item.credential_id ? credentialLabel(item.credential_id) : user.app,
          ].join(" · "),
        );
      for (const release of status.releases)
        addEvent(
          release.recorded,
          t("Yapılandırma", "Configuration") + " · " + routeName(release.route),
          [
            "r" + release.revision,
            release.mode === "check"
              ? t("Denetim", "Check")
              : t("Etkinleştirme", "Activation"),
            t("Nesil ", "Generation ") + release.generation,
          ].join(" · "),
        );
      for (const check of status.checks)
        addEvent(
          check.issued,
          t("Bağlantı denetimi", "Connection check"),
          credentialLabel(check.credential) +
            " · " +
            (check.completed
              ? time(check.completed)
              : t("Tamamlanmadı", "Incomplete")),
        );

      if (!events.length)
        history.append(hint(t("Henüz bir işlem yok.", "No changes yet.")));
      else {
        events.sort((a, b) => Date.parse(b.stamp) - Date.parse(a.stamp));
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
        const sort = select(
          [
            ["desc", t("En yeni önce", "Newest first")],
            ["asc", t("En eski önce", "Oldest first")],
          ],
          t("İşlem sırası", "Activity order"),
        );
        sort.onchange = () => {
          const rows = events.map((x) => x.row);
          if (sort.value === "asc") rows.reverse();
          empty.before(...rows);
        };
        history.append(sort);
        history.append(filter, ...events.map((x) => x.row), empty);
        filter.oninput = () => {
          for (const { stamp, row } of events)
            row.hidden = !normalize(row.textContent + " " + stamp).includes(
              normalize(filter.value),
            );
          empty.hidden = events.some((e) => !e.row.hidden);
        };
      }
    }
    historyRows();
    function studioAccess() {
      if (!user.designs) return t("Yok", "Unavailable");
      return user.readonly ? t("Okuma", "Read") : t("Düzenleme", "Edit");
    }
    function capacityCard() {
      const cap = box(
        "card",
        h(t("Kota ve bütçe", "Quota and budget")),
        hint(
          t("Kurulu üst sınırlar · ", "Installed ceilings · ") +
            (inv.tariff?.revision ??
              t("Kapasite tanımsız", "Capacity missing")),
        ),
        ...(inv.apiVersion === 2
          ? [
              budget(inv),
              hint(
                t(
                  "Teknik kapasite · uygulama kotasından bağımsız",
                  "Technical capacity · independent of business quotas",
                ),
              ),
              box(
                "app-grid",
                fact(
                  t("Alıcı / saniye", "Recipients / second"),
                  inv.limits.second,
                ),
                fact(
                  t("Alıcı / 24 saat", "Recipients / 24 hours"),
                  inv.limits.day,
                ),
                fact(
                  t("Aylık teknik tavan", "Monthly technical ceiling"),
                  dollars(inv.limits.monthlyMicros) + " USD",
                ),
              ),
            ]
          : [budget(inv.limits)]),
        hint(
          t("Eşzamanlı devir", "Concurrent handoffs") +
            " · " +
            inv.concurrent +
            " / " +
            t("Alıcı başına saatlik", "Hourly per recipient") +
            " · " +
            (inv.recipientHour ?? t("Tanımlı değil", "Not configured")),
        ),
        button(t("Teslimat raporu", "Delivery report"), () =>
          navigate("report", true),
        ),
      );

      if (user.messaging)
        cap.prepend(
          button(
            t("Kullanımı ve kuralları aç", "Open usage and rules"),
            () => navigate("usage", true),
            "primary",
          ),
        );
      return cap;
    }
    function appendMessagingGrants(about) {
      about.append(
        box(
          "app-grid",
          fact(
            t("Yönetilen şablonlar", "Managed templates"),
            inv.messaging.managed
              ? t("Yapılandırıldı", "Configured")
              : t("Kapalı", "Disabled"),
          ),
          fact(t("Stüdyo erişiminiz", "Your studio access"), studioAccess()),
          fact(
            t("Şablonsuz içerik", "Direct content"),
            t("Gönderim iznine bağlı", "Requires send permission"),
          ),
        ),
      );
      if (inv.grants.length)
        about.append(
          el("h3", t("Katalog izinleri", "Catalog grants")),
          hint(
            t(
              "Bu kayıtlar katalog izinlerini gösterir. Yönetilen içerik ve yayın sürümü stüdyoda yer alır.",
              "These entries show catalog grants. See the studio for managed content and publication versions.",
            ),
          ),
        );
    }
    function grantDetails() {
      const about = box(
        "card",
        h(t("Şablon izinleri", "Template grants")),
        hint(
          t(
            "Bu uygulamaya atanabilecek içerikler. Bir yayın talebinde kullanmak için ayarlardan seçin.",
            "Available to this application. Select templates in settings to request publication.",
          ),
        ),
      );
      if (inv.apiVersion === 2) {
        about.replaceChildren(
          h(t("İçerik", "Content")),
          hint(
            t(
              "Doğrudan içerik için şablon gerekmez. Kullanılabilir sınıflar ve profiller kayıtlı bağlantıya bağlıdır.",
              "Direct delivery needs no template. Classes and profiles depend on the registered connection.",
            ),
          ),
        );
        if (inv.messaging) appendMessagingGrants(about);
        if (user.designs && ["admin", "editor"].includes(user.role))
          about.append(
            button(t("Stüdyoyu aç", "Open studio"), () =>
              navigate("studio", true),
            ),
          );
      }
      if (!inv.grants.length && inv.apiVersion !== 2)
        about.append(
          el("strong", t("Seçilebilir şablon yok.", "No templates available.")),
        );
      for (const g of inv.grants) {
        const row = box("app-record", grant(g));
        if (selected?.spec.grants.includes(g.id))
          row.append(
            el(
              "span",
              phases[selected.phase] + " · " + t("Seçili", "Selected"),
              "tag",
            ),
          );
        about.append(row);
      }
      filterTemplates(about, [...about.querySelectorAll(".app-record")]);
      const cap = capacityCard();
      return { about, cap };
    }
    const { about, cap } = grantDetails();
    const menu = box("row application-sections");
    const content = box("stack app-content");
    function commercialCard() {
      if (!user.commercial)
        return hint(
          t(
            "Ticari gönderim kapalı. Abonelik başlığı bu yetkiyi vermez.",
            "Commercial sending is off. An unsubscribe header cannot enable it.",
          ),
        );
      const card = box(
        "stack",
        el("h3", t("Ticari taşıma", "Commercial transport")),
        fact(t("Kapsam durumu", "Scope status"), publication),
        hint(commercialHint),
      );
      if (user.role === "admin") {
        const active = effectiveRights(
          status,
          now,
          env === "development" && user.provider === "sink",
          true,
        );
        const missing = commercialRights.filter((k) => !active.has(k));
        if (missing.length)
          card.append(
            el(
              "strong",
              t("Etkin olmayan işlemler · ", "Inactive operations · ") +
                missing.map((k) => rights[k]).join(", "),
              "attention",
            ),
          );
        card.append(
          fact(
            t("İzinli ayrılma kökenleri", "Approved unsubscribe origins"),
            (inv.oneClickOrigins ?? []).join(" · ") || "—",
          ),
        );
        if (!inv.routes.includes("sink"))
          card.append(
            hint(
              t(
                "Yayın için ticari kullanım, ayrı gönderici itibarı ve iki başlığı kapsayan DKIM kanıtı gerekir. Etkin profilleri yazıcıyla doğrulayın.",
                "Publication requires commercial approval, reputation isolation and DKIM covering both headers. Verify available profiles with the writer.",
              ),
            ),
          );
      }
      card.append(
        hint(
          t(
            "İzni geri çekilen niyetleri özgün anahtarla iptal edin. Tüm ticari kuyruğu bekletmek için bu uygulamanın Genel bakış sekmesinden gönderimi duraklatın.",
            "Cancel withdrawn intents by key. To hold the commercial queue, pause sending in this application’s Overview tab.",
          ),
        ),
      );
      return card;
    }
    function senderDetails() {
      const senders = box(
        "card",
        h(t("Göndericiler ve DNS", "Senders and DNS")),
        commercialCard(),
        ...(inv.messaging?.senders ?? []).map((x) => {
          const row = box(
            "app-record profile-record",
            box("stack", el("strong", x.profile), el("code", x.address)),
            el("span", deliveryClasses[x.class], "tag"),
          );
          row.dataset.group = x.class;
          return row;
        }),
        el(
          "h3",
          t("Temel gönderenler ve alan adları", "Base senders and domains"),
        ),
        ...inv.senders.map((x) =>
          box(
            "stack",
            el("strong", x.profile + " · " + x.domain),
            ...(x.addresses ?? []).map((address) =>
              el("small", address, "mono"),
            ),
          ),
        ),
        hint(
          inv.routes.includes("sink")
            ? t(
                "Yerel rotalar gerçek posta göndermez. DNS kaydı gerekmez.",
                "Local routes are offline. No DNS records are required.",
              )
            : t(
                "DKIM, DMARC, MAIL FROM ve SPF ile birlikte yanıt kutusunu doğrulayın. Üretimde null MX için yanıtsız gönderim ayrıca onaylanabilir. DNS değişikliği alan adı sahibine aittir.",
                "Verify DKIM, DMARC, MAIL FROM, SPF and the reply mailbox. Production domains with null MX require explicit no-reply approval. Only the domain owner changes DNS.",
              ),
        ),
        el(
          "strong",
          t("Temel kurulum · ", "Base installation · ") +
            inv.routes.map(routeName).join(" · "),
        ),
        hint(
          t(
            "Rota değişikliği yalnız yeni iletilere uygulanır. Otomatik geçiş kapalı.",
            "Only new messages follow a route change. Automatic failover is off.",
          ),
        ),
      );
      if (user.role === "admin" && !inv.routes.includes("sink")) {
        const p = data.preview;
        if (!p?.fresh)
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
            hint(time(p.observed)),
            ...p.rows.map((row) =>
              el(
                "p",
                row.domain +
                  " · " +
                  (row.errors
                    .map(
                      (x) =>
                        ({
                          commercial: t(
                            "Ticari kullanım onayı eksik",
                            "Commercial approval missing",
                          ),
                          one_click: t(
                            "Tek tıkla ayrılma kanıtı eksik",
                            "One-click proof missing",
                          ),
                          provider_policy: t(
                            "Sağlayıcı kanıtı, rota, olay veya tahsis uyumsuz.",
                            "Check provider evidence, route, events and allocation.",
                          ),
                          provider_capacity: t(
                            "Ortak havuz sağlayıcının kullanılabilir kotasını aşıyor",
                            "Shared capacity exceeds the available provider quota",
                          ),
                          reputation: t(
                            "İtibar ayrımı doğrulanmadı",
                            "Reputation isolation unverified",
                          ),
                        })[x] ?? x,
                    )
                    .join(", ") || t("Kayıtlar eşleşiyor", "Records match")),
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

      return senders;
    }
    const senders = senderDetails();
    function senderTools() {
      const senderRows = [...senders.querySelectorAll(".profile-record")];
      if (senderRows.length > 1)
        searchRows(
          senderRows,
          t("Profil veya adres ara", "Find profile or address"),
          Object.entries(deliveryClasses).filter(([key]) =>
            senderRows.some((row) => row.dataset.group === key),
          ),
          t("Gönderici sınıfı", "Sender class"),
        );
      const providers =
        user.role === "admin" && inv.messaging && user.providerManagement
          ? providerWorkspace(ui, time, user.commercial)
          : null;
      if (providers)
        senders.append(
          button(t("Sağlayıcıları yönet", "Manage providers"), () =>
            tab("providers", true),
          ),
        );
      return providers;
    }
    const providers = senderTools();
    const pause = panel.querySelector("[data-pause]");
    const lastCheck = fact(
      t("Son bağlantı denetimi", "Last connection check"),
      latestCheck ?? t("Henüz yapılmadı", "Not checked yet"),
    );
    decorateCredentials();
    function decorateCredentials() {
      const byId = new Map(status.keys.map((key) => [key.id, key]));
      const credentialsRows = [...credentials.querySelectorAll(".credential")];
      for (const row of credentialsRows) {
        const k = byId.get(row.dataset.key);
        if (!k) continue;
        const heading = row.querySelector("strong");
        heading.after(el("small", k.scopes.join(", "), "mono"));
        heading.textContent = k.scopes
          .map((right) => rights[right] ?? right)
          .join(" · ");
        const delta = Date.parse(k.expiresAt) - now;
        const state = keyState(k, delta);
        row.dataset.group = state;
        let title = t("Süresi geçerli", "In date");
        if (state === "soon")
          title =
            delta <= 86400000
              ? t("24 saat içinde dolacak", "Expires within 24 hours")
              : t("7 gün içinde dolacak", "Expires within 7 days");
        if (state === "valid" || state === "soon")
          row.firstChild.after(
            el("span", title, state === "soon" ? "pill review" : "pill active"),
          );
      }
      if (credentialsRows.length > 1)
        searchRows(
          credentialsRows,
          t("Anahtar öneki, yetki veya profil", "Key prefix, right or profile"),
          [
            ["valid", t("7 gün ve üzeri", "At least 7 days")],
            ["soon", t("7 gün içinde dolacak", "Expires within 7 days")],
            ["expired", t("Süresi doldu", "Expired")],
            ["revoked", t("İptal edildi", "Revoked")],
          ],
          t("Anahtar durumu", "Key status"),
        );
      if (!credentialsRows.length)
        credentials.append(
          hint(
            t(
              "Anahtar bulunmuyor. Yetkileri kurulum talebinde belirleyin.",
              "No keys. Select permissions in the setup request.",
            ),
          ),
        );
    }
    const nextStep = box(
      "card app-next",
      h(t("Bağlantı ve erişim", "Connection and access")),
      box(
        "app-grid",
        lastCheck,
        fact(t("API anahtarı", "API keys"), status.keys.length),
        ...(status.keys.some((k) => k.notificationRelay)
          ? [
              fact(
                t("Bildirim işçisi anahtarı", "Relay keys"),
                status.keys.filter((k) => k.notificationRelay).length,
              ),
            ]
          : []),
        fact(t("Sertifika", "Certificates"), certificateCount),
      ),
    );
    const verification = el("p", "", "caption");
    function appendEndpoint() {
      if (data.endpoint) {
        if (current && head.mode === "check") {
          const pairs = status.peers.filter((p) => !p.until);
          const verified = pairs.filter(
            (p) =>
              !p.revoked &&
              validNow(p, now) &&
              status.keys.some(
                (k) =>
                  k.id === p.key && !k.revoked && Date.parse(k.expiresAt) > now,
              ) &&
              status.checks.some(
                (x) =>
                  x.credential === p.key &&
                  x.certificate === p.certificate &&
                  x.generation === head.generation &&
                  x.completed &&
                  Date.parse(x.completed) <= now &&
                  Date.parse(x.completed) > now - 600000,
              ),
          );
          verification.textContent =
            t(
              "Son 10 denetimde doğrulanan kimlikler · 10 dakika",
              "Verified identities in the last 10 checks · 10 minutes",
            ) +
            " · " +
            verified.length +
            " / " +
            pairs.length;
          nextStep.append(verification);
        }
        nextStep.append(
          fact(t("Özel API", "Private API"), data.endpoint + "/v2"),
          fact("X-HodeConnect-Expected-Scope", user.scope),
          fact(
            t("Mesaj politikası", "Messaging policy"),
            inv.messaging?.revision ?? "—",
          ),
          hint(
            t(
              "Önce VPN ve mTLS ile her kimliği denetleyin. Etkinleştirme ve kimlik yenileme için ayrı imzalı yayın gerekir.",
              "Check each identity over VPN and mTLS. Activation and rotation require a separate signed release.",
            ),
          ),
        );
      }
    }
    appendEndpoint();
    function instructions() {
      if (status.stopped)
        return t(
          "Yeniden açmak için yeni kimlik ve bağımsız inceleme gerekir.",
          "Reopening requires a new identity and independent review.",
        );
      if (status.paused)
        return t(
          "Gönderimi sürdürmek için bağımsız operatör incelemesi gerekir.",
          "An independent operator must review resumption.",
        );
      if (!head)
        return t(
          "Bağlantıyı denemek için önce operatörün bu uygulamaya imzalı bir kontrol yapılandırması yüklemesi gerekir.",
          "An operator must install a signed check configuration before you can test connectivity.",
        );
      if (!current)
        return t(
          "Yapılandırma ve süreleri operatörle doğrulayın.",
          "Ask an operator to verify the configuration and its expiry.",
        );
      return t(
        "Ürün sunucusundan bağlantıyı e-posta göndermeden doğrulayın.",
        "Verify connectivity from the product server without sending email.",
      );
    }
    nextStep.append(hint(instructions()));
    if (pause) nextStep.append(box("app-actions", pause));
    if (user.provider === "sink") overview.querySelector(".hint")?.remove();
    overview.querySelector("h2").textContent = t(
      "Teslimat ayarları",
      "Delivery settings",
    );
    overview.querySelector(".facts b").textContent = routeName(
      head?.route ?? user.provider,
    );
    const home = box("stack", overview, nextStep);
    function proposalCard() {
      if (user.role === "admin") {
        const proposal = box("card", h(t("Ayar talebi", "Settings request")));
        if (selected) {
          proposal.append(
            box(
              "row",
              el(
                "strong",
                selected.spec.name +
                  " · " +
                  routeName(selected.spec.route) +
                  " · r" +
                  selected.revision,
              ),
              el(
                "span",
                head?.proposal === selected.digest
                  ? t("İmzalı yapılandırmada", "In signed configuration")
                  : phases[selected.phase],
                "tag",
              ),
            ),
            hint(time(selected.updated) + " · " + selected.spec.team),
            budget(selected.spec),
          );
        } else
          proposal.append(
            hint(
              t(
                "Bu uygulama için henüz ayar talebi yok. Ayarlar üzerinden taslak hazırlayabilirsiniz.",
                "No settings request for this application yet. Edit settings to prepare a draft.",
              ),
            ),
          );
        if (!admin)
          proposal.append(
            hint(
              user.readonly
                ? t("Salt okunur oturum.", "Read-only session.")
                : t(
                    "Kota ve tarife tanımlanmadan ayarlar düzenlenemez.",
                    "Settings require configured limits and a tariff.",
                  ),
            ),
          );
        home.append(proposal);
      }
    }
    proposalCard();

    const shortcuts = box("app-shortcuts");
    const guide = {
      overview: t(
        "Etkin bağlantıyı kontrol edin. Kaydedilen ayar talepleri ancak imzalı kurulumla etkinleşir.",
        "Review the active connection. Saved requests take effect after signed installation.",
      ),
      keys: t(
        "Yetkileri ve süreleri karşılaştırın. İptal öncesinde bağlı işlemleri kontrol edin.",
        "Compare rights and expiry. Review dependent operations before revoking a key.",
      ),
      certificates: t(
        "Sertifikayı değiştirmeden önce bağlı anahtarları kontrol edin.",
        "Review linked keys before rotating a certificate.",
      ),
      senders: t(
        "Gönderim isteğinde kullanılabilecek profilleri ve adresleri inceleyin.",
        "Check sender profiles and addresses for submission requests.",
      ),
      providers: t(
        "Önce bağlantıyı seçin. Adres kuralı profilden, profil uygulama varsayılanından önce gelir.",
        "Choose a connection. Address rules take priority over profiles, then the application default.",
      ),
      grants: t(
        "Şablon kullanımı ile içerik düzenleme yetkisini ayrı değerlendirin.",
        "Check template use and editing rights separately.",
      ),
      limits: t(
        "Altyapının teknik kapasitesini ve uygulamaya ait kullanım kurallarını ayrı izleyin.",
        "Track technical capacity and app usage rules separately.",
      ),
      connection: t(
        "Önce kimliği seçin, ardından uygulama sunucusundan yanıt verin. Denetim e-posta göndermez.",
        "Select an identity and respond from the app server. The check sends no email.",
      ),
      history: t(
        "Son erişim değişikliklerini, yapılandırmaları ve bağlantı denetimlerini inceleyin.",
        "Review recent access changes, configurations and checks.",
      ),
    };
    const intro = el("p", undefined, "section-intro");
    function addShortcuts() {
      if (data.endpoint && navigator.clipboard?.writeText) {
        const copy = (name, value) =>
          button(name, async () => {
            try {
              await navigator.clipboard.writeText(value);
              notice(t("Kopyalandı", "Copied"));
            } catch {
              notice(
                t(
                  "Kopyalanamadı. Değeri elle seçin.",
                  "Copy unavailable. Select the value manually.",
                ),
                true,
              );
            }
          });
        checks.prepend(
          box(
            "app-grid",
            fact("API", data.endpoint + "/v2"),
            fact("X-HodeConnect-Expected-Scope", user.scope),
          ),
          box(
            "app-actions",
            copy(
              t("API adresini kopyala", "Copy API URL"),
              data.endpoint + "/v2",
            ),
            copy(t("Kapsamı kopyala", "Copy scope"), user.scope),
          ),
        );
      }
      if (user.role !== "admin") return;
      cap.append(
        button(t("Maliyetleri incele", "Review costs"), () =>
          navigate("finance", true),
        ),
      );
      history.append(
        button(t("Personel işlemlerini aç", "Open staff audit"), () =>
          navigate("audit", true),
        ),
      );
    }
    addShortcuts();
    const pages = [
      ["overview", t("Genel bakış", "Overview"), home],
      ["keys", t("API anahtarları", "API keys"), credentials],
      ["certificates", t("Sertifikalar", "Certificates"), certificates],
      ["senders", t("Göndericiler", "Senders"), senders],
      ...(providers
        ? [["providers", t("Sağlayıcılar", "Providers"), providers.root]]
        : []),
      ...(user.role === "admin"
        ? [["grants", t("Şablon izinleri", "Template grants"), about]]
        : []),
      ["limits", t("Kota ve bütçe", "Quota and budget"), cap],
      ["connection", t("Bağlantı", "Connection"), checks],
      ["history", t("İşlem geçmişi", "Activity log"), history],
    ];
    const staleAt = refreshDeadline(now);
    function expireSnapshot() {
      if (Date.now() < staleAt || summary.dataset.stale) return;
      summary.dataset.stale = "1";
      lastCheck.querySelector("b").textContent = t(
        "Tekrar doğrulayın",
        "Verify again",
      );
      snapshot.textContent = t("Durumu yenileyin", "Refresh status");
      verification.remove();
      const decision = summary.querySelector("#settings-hold");
      if (decision && Date.parse(head.expires) <= Date.now())
        decision.textContent = t(
          "Bağ süresini ve ayar kilidini yeniden doğrulamak için durumu yenileyin.",
          "Refresh status to recheck binding expiry and the settings lock.",
        );
      checks.replaceChildren(
        h(t("Tekrar doğrulayın", "Verify again")),
        button(t("Durumu yenile", "Refresh status"), () =>
          navigate("controls", false, false, "connection"),
        ),
      );
      if (data.preview)
        senders.prepend(el("strong", t("Tekrar doğrulayın", "Verify again")));
    }
    setTimeout(expireSnapshot, Math.max(1, staleAt - Date.now() + 10));
    async function tab(id, focus = false) {
      if (activeSection === "providers" && providers && !providers.leave()) {
        section.value = activeSection;
        return;
      }
      expireSnapshot();
      const [name, label, body] =
        pages.find(([name]) => name === id) ?? pages[0];
      activeSection = name;
      remember(name);
      section.value = name;
      intro.textContent = guide[name];
      content.replaceChildren(intro, body);
      content.setAttribute("aria-label", label);
      Array.from(menu.children).forEach((b, j) =>
        b.setAttribute("aria-current", String(pages[j][0] === name)),
      );
      if (focus) content.focus();
      if (name === "providers") {
        section.disabled = true;
        try {
          await providers.load();
        } finally {
          section.disabled = false;
        }
      }
    }
    menu.setAttribute("role", "group");
    menu.setAttribute(
      "aria-label",
      t("Uygulama bölümleri", "Application sections"),
    );
    content.tabIndex = -1;
    content.setAttribute("role", "region");
    pages.forEach(([name, title]) => {
      const item = button(title, () => tab(name));
      item.dataset.section = name;
      item.title = guide[name];
      menu.append(item);
    });
    for (const [target, label, value] of [
      ["keys", t("Anahtarları incele", "Review keys"), status.keys.length],
      [
        "senders",
        t("Profilleri incele", "Review profiles"),
        new Set(
          inv.messaging?.senders.map((x) => x.profile) ??
            inv.senders.map((x) => x.profile),
        ).size,
      ],
      ...(providers
        ? [["providers", t("Yönlendirmeyi aç", "Open routing"), "→"]]
        : [["connection", t("Denetimi aç", "Open checks"), "→"]]),
    ]) {
      const shortcut = button(label, () => tab(target, true));
      shortcut.append(el("b", value));
      shortcuts.append(shortcut);
    }
    home.prepend(shortcuts);
    const section = select(
      pages.map(([id, text]) => [id, text]),
      t("Uygulama bölümü", "Application section"),
      tab,
    );
    section.className = "application-section";
    detail.append(box("app-workspace", menu, section, content));
    return tab(appView);
  }
  function renderList() {
    const list = box("stack");
    root.append(list);
    const grants = user.management
      ? box(
          "card",
          el("h2", t("Uygulama kurulumu", "Application setup")),
          el(
            "p",
            t(
              "Uygulama adını ve sorumlu ekibi kaydedin. Gönderici ve bağlantı izinleri kurulumda doğrulanır. v2 için şablon ve işletme kotası isteğe bağlıdır.",
              "Save the name and owner. Setup verifies senders and connection permissions. Templates and business quotas are optional in v2.",
            ),
          ),
          environment(),
          hint(
            t(
              "Yönetici taslağı kaydeder. İşletmeci ağ ve kimliği doğrular. Yayın sahibi kurulumu imzalar. Gönderimsiz bağlantı testinden sonra etkinleştirme ayrıca onaylanır.",
              "An administrator saves a draft. The operator verifies network and identity. The release owner signs the installation. Activation requires separate approval after a connection check without delivery.",
            ),
          ),
        )
      : ui.applicationList(true);
    const choices = [...grants.querySelectorAll(".application-choice")];
    if (choices.length > 1) {
      const find = el("input");
      find.type = "search";
      find.placeholder = t(
        "Ürün, uygulama veya ortam ara",
        "Search product, application or environment",
      );
      find.setAttribute("aria-label", find.placeholder);
      const none = hint(
        t("Bu aramayla eşleşen uygulama yok.", "No matching application."),
      );
      none.hidden = true;
      none.setAttribute("role", "status");
      grants.firstChild.after(find, none);
      find.oninput = () => {
        for (const row of choices)
          row.hidden = !normalize(row.textContent).includes(
            normalize(find.value),
          );
        none.hidden = choices.some((row) => !row.hidden);
      };
    }
    if (!user.management)
      grants.querySelector("h2").textContent = t(
        "Erişebildiğim uygulamalar",
        "Applications I can access",
      );
    const records = box(
      "card",
      h(t("Taslaklar ve kurulum talepleri", "Drafts and setup requests")),
      hint(
        user.management
          ? t(
              "Bu liste taslakları ve talepleri gösterir. Bağlı uygulamaları doğrulamak için Genel görünüm’de Platform sağlığına bakın. Kurulum isteği gönderimi başlatmaz.",
              "This list contains drafts and requests. Check Platform health on the dashboard to verify connected applications. Setup requests do not start delivery.",
            )
          : t(
              "Seçili uygulamanın ayarları ve bu uygulamadan başlattığınız kurulumlar. Kurulum tamamlandığında yukarıdaki listeden yeni uygulamaya geçin.",
              "Settings for the selected application and setups started from it. After setup, switch to the new application in the list above.",
            ),
      ),
      el("small", user.scope, "mono"),
    );
    list.append(grants, records);
    if (!data.create && !user.readonly)
      records.append(
        hint(
          t(
            "Bu ortamda yeni uygulama oluşturma izniniz yok.",
            "You do not have permission to create applications in this environment.",
          ),
        ),
      );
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
      [
        ["", t("Tüm temel bağlantılar", "All base connections")],
        ...inv.routes.map((x) => [x, routeName(x)]),
      ],
      t("Temel bağlantı", "Base connection"),
    );
    const results = box("stack");
    const count = el("output");
    const filterButton = button(t("Filtrele", "Filter"), async () =>
      load(filters()),
    );
    search.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) filterButton.click();
    };
    const reset = button(t("Temizle", "Clear"), async () => {
      phase.value = provider.value = search.value = "";
      await load(filters());
      search.focus();
    });
    records.append(
      box(
        "row application-filters",
        search,
        phase,
        provider,
        filterButton,
        reset,
      ),
      count,
      results,
    );
    const filters = () => ({
      phase: phase.value || undefined,
      provider: provider.value || undefined,
      search: search.value,
    });
    async function load(criteria, cursors = []) {
      results.setAttribute("aria-busy", "true");
      try {
        const page = await command("applicationStatus", {
          ...criteria,
          after: cursors.at(-1),
        });
        rows(page, criteria, cursors);
      } finally {
        results.removeAttribute("aria-busy");
      }
    }
    function canReview(item) {
      return (
        admin &&
        (item.scope === user.scope ||
          (data.create &&
            !user.readonly &&
            (item.saved_phase ?? item.phase) === "draft"))
      );
    }
    function applicationRow(item) {
      const line = box(
        "row application-choice",
        box(
          "name",
          el("strong", item.spec.name),
          el("small", item.scope, "mono"),
          el(
            "small",
            t("Temel bağlantı · ", "Base connection · ") +
              routeName(item.spec.route) +
              " · r" +
              item.revision +
              " · " +
              time(item.updated),
          ),
        ),
        el(
          "span",
          head?.proposal === item.digest && item.scope === user.scope
            ? t("İmzalı yapılandırmada", "In signed configuration")
            : phases[item.phase],
          "tag",
        ),
      );
      if (
        ((item.saved_phase ?? item.phase) === "closed" ||
          !data.create ||
          user.readonly) &&
        item.scope !== user.scope
      ) {
        const details = el("details");
        details.append(
          el("summary", t("Kurulum ayrıntıları", "Setup details")),
          hint(
            item.phase === "closed"
              ? t(
                  "Kurulum ekibiyle kapsamı, sürümü ve kayıt özetini doğrulayın. İstek tek başına erişim açmaz.",
                  "Confirm the scope, revision and digest with the setup team. This request alone grants no access.",
                )
              : t(
                  "Bu kayıt salt okunur. Düzenlemek için güncel yetki gerekir.",
                  "This record is read-only. Editing requires current access.",
                ),
          ),
          el(
            "small",
            t("Kayıt özeti · ", "Record digest · ") + item.digest,
            "mono",
          ),
          hint(
            [item.spec.team, item.spec.backup, item.spec.purpose].join(" · "),
          ),
          budget(item.spec),
        );
        if (item.spec.provision) {
          for (const row of item.spec.provision.senders)
            details.append(fact(row.profile, senderSummary(row)));
          details.append(hint(item.spec.provision.rights.join(" · ")));
        }
        line.append(details);
      }
      if (canReview(item)) {
        const review = button(t("İncele", "Review"), () =>
          item.scope === user.scope
            ? editInstalled(() => navigate("controls", false, false, "list"))
            : wizard(item, false),
        );
        review.setAttribute(
          "aria-label",
          review.textContent + " · " + item.scope,
        );
        line.append(review);
        if (item.scope === user.scope) guardEdit(review, line, "review-hold");
      }
      return line;
    }
    function rows(page, previous = filters(), cursors = []) {
      count.textContent =
        t("Bu sayfadaki kayıt sayısı · ", "Records on this page · ") +
        page.items.length;
      results.replaceChildren();
      reset.hidden = !(
        previous.phase ||
        previous.search ||
        previous.provider ||
        cursors.length
      );
      if (!page.items.length)
        results.append(
          hint(
            previous.phase || previous.search || previous.provider
              ? t("Eşleşme yok", "No matches")
              : t("Henüz bir taslak yok.", "No drafts yet."),
          ),
        );
      for (const item of page.items) {
        const line = applicationRow(item);
        results.append(line);
      }
      if (page.more || cursors.length) {
        const move = async (next) => {
          const criteria = filters();
          await load(
            criteria,
            JSON.stringify(criteria) === JSON.stringify(previous) ? next : [],
          );
          results.tabIndex = -1;
          results.focus();
        };
        const pager = box(
          "row",
          el("small", t("Sayfa ", "Page ") + (cursors.length + 1)),
        );
        if (cursors.length)
          pager.prepend(
            button(t("Önceki sayfa", "Previous page"), () =>
              move(cursors.slice(0, -1)),
            ),
          );
        if (page.more)
          pager.append(
            button(t("Sonraki sayfa", "Next page"), () =>
              move([...cursors, page.items.at(-1).scope]),
            ),
          );
        results.append(pager);
      }
    }
    rows(data);
  }
  function initialSpec(item, installed, baseline) {
    const s = structuredClone(
      item?.spec ??
        baseline ?? {
          name: installed ? user.app : "",
          team: "",
          backup: "",
          purpose: "",
          grants: [],
          keys: [],
          copies: false,
          route: installed ? (head?.route ?? user.provider) : user.provider,
          apiVersion: 2,
        },
    );
    if (s.apiVersion !== 2) {
      s.apiVersion = 2;
      s.grants = [];
      s.copies = false;
      delete s.day;
      delete s.second;
      delete s.monthlyMicros;
    }
    return s;
  }
  function wizard(item, installed) {
    if (installed && !user.management && inv.apiVersion !== 2)
      return notice(
        t(
          "Bu uygulamanın tüm kimliklerini REST v2 ile yenileyin, ardından ayarları açın.",
          "Reissue all credentials for REST v2 before editing this application.",
        ),
        true,
      );
    const pages = [
      t("Uygulama ve ortam", "Application and environment"),
      t("İçerik ve gönderici", "Content and sender"),
      installed
        ? t("Yetkiler ve bütçe", "Rights and budget")
        : t("Göndericiler ve erişim", "Senders and access"),
      t("Kontrol ve teslim", "Review and submit"),
    ];
    const order = installed ? [0, 1, 2, 3] : [0, 2, 3];
    const opener = document.activeElement;
    const baseline = installed ? data.effective?.spec : undefined;
    const s = initialSpec(item, installed, baseline);
    const labels = {
      provision: t("Kurulum talebi", "Setup request"),
      apiVersion: t("API sürümü", "API version"),
      name: t("Görünen ad", "Display name"),
      team: t("Sorumlu ekip", "Owner team"),
      backup: t("Yedek sorumlu", "Backup owner"),
      purpose: t("Amaç", "Purpose"),
      grants: t("Şablonlar", "Templates"),
      keys: t("API yetkileri", "API rights"),
      copies: "CC / BCC",
      route: t("Temel bağlantı", "Base connection"),
      second: t("Alıcı / saniye", "Recipients / second"),
      day: t("Alıcı / 24 saat", "Recipients / 24 hours"),
      monthlyMicros: t("Aylık bütçe (USD)", "Monthly budget (USD)"),
    };
    const describe = (key, value) => {
      if (key === "route") return routeName(value);
      if (value === undefined) return "—";
      if (key === "provision")
        return [
          ...value.senders.map((x) => x.profile + " · " + senderSummary(x)),
          ...value.rights,
        ].join("\n");
      if (key === "monthlyMicros") return dollars(value) + " USD";
      if (key === "copies") return value ? t("Açık", "Yes") : t("Kapalı", "No");
      if (key === "keys")
        return (
          value.map((k) => rights[k] ?? k).join(" · ") || t("Seçilmedi", "None")
        );
      if (key === "grants")
        return (
          value
            .map((id) => {
              const g = inv.grants.find((x) => x.id === id);
              return g
                ? grantName(g) +
                    " · " +
                    g.brand +
                    " · " +
                    g.id.split("/").slice(-2).join(" v")
                : id;
            })
            .join("\n") || t("Seçilmedi", "None")
        );
      return String(value);
    };
    const copiesAllowed = () => installed && !!inv.messaging?.copies;
    const dedicated = installed && user.commercial;
    const installedPlan = () => ({
      senders: (inv.messaging?.senders ?? []).map(
        ({ profile, address, class: kind }) => ({
          profile,
          address,
          class: kind,
        }),
      ),
      rights: [
        ...new Set([
          ...(dedicated ? commercialRights : []),
          ...(dedicated || !s.keys.length ? inv.keys : s.keys),
        ]),
      ],
    });
    if (dedicated && !s.provision) {
      s.provision = installedPlan();
      if (item) setDirty(true);
    }

    let slug = item?.scope.split("/")[2] ?? (installed ? user.app : "");
    const subject = () =>
      [
        user.organization,
        user.project,
        slug || t("teknik-ad", "technical-id"),
        user.environment,
      ].join("/");
    const old = [...root.childNodes];
    const selectable = (k) =>
      inv.keys.includes(k) && (!s.provision || s.provision.rights.includes(k));
    const invalid = () =>
      (s.copies && !copiesAllowed()) ||
      s.keys.some((k) => !selectable(k)) ||
      !inv.routes.includes(s.route);
    const stale = t(
      "Kayıtlı izinleri ve rotayı yeniden kontrol edin.",
      "Review saved rights and route.",
    );

    function back() {
      if (leave()) {
        setDirty(false);
        root.replaceChildren(...old);
        if (opener?.isConnected) opener.focus();
        else heading.querySelector("button")?.focus();
      }
    }
    const form = el("form", undefined, "card app-form");
    form.oninput = (event) => {
      if (event.target.type !== "search") setDirty(true);
    };
    const title = h("");
    const current = el("strong", "", "mono");
    const progress = el("ol", undefined, "app-steps");
    const draftTitle = item
      ? t("Taslağı düzenle", "Edit draft")
      : t("Yeni uygulama", "New application");
    const formHead = box(
      "row",
      el(
        "h1",
        installed ? t("Uygulama ayarları", "Application settings") : draftTitle,
      ),
      button(
        showList ? t("Listeye dön", "Back to list") : t("Vazgeç", "Cancel"),
        back,
      ),
    );
    const context = box("app-actions", environment(), current);
    root.replaceChildren(formHead, context, progress, form);
    let fields;
    const examples = {
      name: t("Örn. Sipariş Bildirimleri", "e.g. Order Updates"),
      slug: "order-updates",
      team: t("Örn. Platform ekibi", "e.g. Platform team"),
      backup: t("Örn. Nöbetçi ekip", "e.g. On-call team"),
      purpose: t(
        "Örn. Servis kesintisi bildirimleri",
        "e.g. Service outage alerts",
      ),
    };
    let amount = dollars(s.monthlyMicros ?? 0);
    function field(name, label, max) {
      const input = el("input");
      input.name = name;
      input.dataset.field = name;
      input.required = true;
      input.maxLength = 64;
      const money = name === "monthlyMicros";
      input.value = name === "slug" ? slug : s[name];
      if (money) input.value = amount;
      input.placeholder = examples[name] ?? "";
      input.autocomplete = "off";
      if (name === "slug") {
        input.pattern = String.raw`[a-z][a-z0-9\-]{0,47}`;
        input.maxLength = 48;
        input.readOnly = !!item || installed;
        input.title = t(
          "Küçük harfle başlayın. En fazla 48 küçük harf, rakam veya tire.",
          "Start with a lowercase letter. Up to 48 lowercase letters, digits or hyphens.",
        );
      } else if (money) {
        input.inputMode = "decimal";
        input.maxLength = 18;
      } else if (max) {
        input.type = "number";
        input.min = 1;
        input.max = max;
        input.step = "1";
      } else
        input.pattern = String.raw`[\p{L}\p{M}\p{N} ._\(\)\-]*[\p{L}\p{N}][\p{L}\p{M}\p{N} ._\(\)\-]*`;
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
        } else if (money) {
          amount = input.value.trim();
          const [whole, fraction = ""] = amount.split(/[.,]/);
          const micros = /^\d+([.,]\d{1,6})?$/.test(amount)
            ? Number(whole + fraction.padEnd(6, "0"))
            : Number.NaN;
          const ok =
            Number.isSafeInteger(micros) && micros > 0 && micros <= max;
          input.setCustomValidity(
            ok
              ? ""
              : t(
                  "Sıfırdan büyük bir USD tutarı girin. En fazla 6 ondalık basamak kullanın. Üst sınır ",
                  "Enter a positive USD amount with up to 6 decimal places. Maximum ",
                ) +
                  dollars(max) +
                  " USD",
          );
          s[name] = micros;
        } else s[name] = max ? input.valueAsNumber : input.value;
      };
      if (money) input.oninput();
      const wrap = el("label", label);
      wrap.append(input);
      if (money)
        wrap.append(
          el(
            "small",
            t(
              "Binlik ayırıcı kullanmayın. Nokta veya virgül ondalık ayırıcıdır. Örneğin 1.000 = 1 USD.",
              "No thousands separators. A dot or comma marks decimals. For example 1.000 = 1 USD.",
            ),
          ),
        );
      if (name === "slug")
        wrap.append(
          el(
            "small",
            input.readOnly
              ? t(
                  "Kurulum kimliği değiştirilemez.",
                  "The setup ID is permanent.",
                )
              : input.title,
          ),
        );
      if (max)
        wrap.append(
          el(
            "small",
            t("En fazla ", "Maximum ") + (money ? dollars(max) + " USD" : max),
          ),
        );
      if (name === "purpose") wrap.className = "wide";
      fields.append(wrap);
    }
    function check(group, value, child, changed) {
      const input = el("input");
      input.type = "checkbox";
      input.checked = group === "copies" ? s.copies : s[group].includes(value);
      input.onchange = () => {
        if (group === "copies") s.copies = input.checked;
        else {
          s[group] = input.checked
            ? [...s[group], value]
            : s[group].filter((x) => x !== value);
          changed?.();
        }
      };
      const wrap = el("label", undefined, "permission");
      wrap.append(input, child);
      form.append(wrap);
      return wrap;
    }
    let expectedRevision = item?.revision ?? 0;
    async function compareLatest() {
      const page = await command("applicationStatus", {
        search: subject().split("/")[2],
      });
      const remote = page.items.find((row) => row.scope === subject());
      const conflict = box(
        "card attention",
        h(t("Kayıt değişti", "Record changed")),
        hint(
          t(
            "Sizin girişiniz → sunucudaki değer. Kaydetmek için güncel kaydı açın.",
            "Your entry → server value. Reopen the latest record before saving.",
          ),
        ),
      );
      if (remote)
        for (const k of new Set([
          ...Object.keys(s),
          ...Object.keys(remote.spec),
        ])) {
          if (JSON.stringify(remote.spec[k]) !== JSON.stringify(s[k]))
            conflict.append(
              fact(
                labels[k],
                describe(k, s[k]) + " → " + describe(k, remote.spec[k]),
              ),
            );
        }
      const copy = el("textarea");
      copy.readOnly = true;
      copy.value = JSON.stringify(s, null, 2);
      copy.setAttribute("aria-label", t("Taslak JSON", "Draft JSON"));
      conflict.append(
        copy,
        button(t("Taslağı seç", "Select draft"), () => {
          copy.focus();
          copy.select();
        }),
      );
      if (
        remote &&
        item &&
        remote.scope === item.scope &&
        remote.revision > expectedRevision &&
        remote.phase !== "closed"
      ) {
        conflict.append(
          button(t("Taslağımla devam et", "Keep my draft"), () => {
            expectedRevision = remote.revision;
            conflict.remove();
            step(0);
            setDirty(true);
            notice(
              t(
                "Taslağı gözden geçirip tekrar kaydedin.",
                "Review your draft and save again.",
              ),
            );
          }),
        );
      }
      conflict.append(
        button(t("Güncel kaydı aç", "Open latest"), () =>
          navigate("controls", false, false, installed ? "overview" : "list"),
        ),
      );
      conflict.tabIndex = -1;
      for (const control of form.elements) control.disabled = true;
      conflict.dataset.conflict = "";
      form.prepend(conflict);
      form.inert = false;
      conflict.focus();
    }
    function needsSetup() {
      if (!installed || !s.provision) return false;
      const senders = inv.messaging?.senders ?? [];
      return (
        s.provision.senders.length !== senders.length ||
        s.provision.senders.some(
          (row) =>
            !senders.some(
              (x) =>
                x.profile === row.profile &&
                x.address === row.address &&
                x.class === row.class,
            ),
        ) ||
        s.provision.rights.some((k) => !inv.keys.includes(k))
      );
    }
    function unready() {
      if (!installed || inv.routes.includes("sink")) return false;
      const p = data.preview;
      return (
        !p?.fresh ||
        Date.now() >= p.until ||
        p.rows.some((x) => x.errors.length) ||
        (s.day ?? inv.allocation?.day ?? Infinity) > p.ceiling.day ||
        (s.second ?? inv.allocation?.second ?? Infinity) > p.ceiling.second
      );
    }
    function validationPage(field) {
      if (["keys", "route", "second", "day", "monthlyMicros"].includes(field))
        return 2;
      if (installed && ["copies", "grants"].includes(field)) return 1;
      return 0;
    }
    async function saveFailed(error) {
      if (error.status === 423 && error.field === "publication") {
        held = true;
        step(3);
        notice(publicationHold, true);
        return;
      }
      if (error.status === 422 || error.field === "slug") {
        step(validationPage(error.field));
        if (error.field === "route") {
          notice(
            t(
              "Ortamın rotasını, sağlayıcı doğrulamasını ve kapasiteyi kontrol edin. Ticari gönderim için geliştirmede yerel rota, üretimde SES gerekir.",
              "Check environment route, provider evidence and capacity. Commercial mail requires a development sink or production SES.",
            ),
            true,
          );
          return;
        }
        if (error.field === "provision") {
          step(installed ? 1 : 2);
          notice(
            t(
              "Talep kurulumla eşleşmiyor. Göndericileri ve işlem yetkilerini karşılaştırın.",
              "Setup request does not match the installation. Compare senders and API rights.",
            ),
            true,
          );
          return;
        }
        if (error.field === "slug") {
          form.inert = false;
          const id = form.querySelector('[name="slug"]');
          notice(
            t(
              "Bu teknik ad kullanımda. Başka bir ad seçin.",
              "This technical ID is taken. Choose another.",
            ),
            true,
          );
          id.focus();
          return;
        }
        throw error;
      }
      if (![409, 412].includes(error.status)) throw error;
      await compareLatest();
    }
    let held = false;
    let invalidSetup = false;
    function readyForSave(submit) {
      if (held) return false;
      if (!form.reportValidity()) return false;
      if (invalidSetup) {
        step(installed ? 1 : 2);
        form.reportValidity();
        return;
      }
      if (invalid()) {
        if (s.keys.some((k) => !selectable(k))) step(2);
        notice(stale, true);
        return;
      }
      if (submit && (needsSetup() || unready())) {
        step(3);
        return;
      }
      return true;
    }
    async function save(submit) {
      if (!readyForSave(submit)) return;
      const published = installed
        ? t("Yayın talebi kaydet", "Request publication")
        : t("Kapalı oluştur", "Create closed");
      const label = submit ? published : t("Taslak kaydet", "Save draft");
      const change = await confirmChange(
        label,
        t("Gönderim yetkisi vermez.", "Does not enable dispatch."),
        subject(),
      );
      if (!change) return;
      if (submit && (needsSetup() || unready())) {
        step(3);
        return;
      }
      form.inert = true;
      let saved;
      try {
        saved = await command("applicationSave", {
          ...change,
          subject: subject(),
          revision: expectedRevision,
          spec: s,
          submit,
        });
      } catch (error) {
        return await saveFailed(error);
      } finally {
        form.inert = false;
      }
      setDirty(false);
      await navigate("controls", false, false, installed ? "overview" : "list");
      notice(phases[saved.phase] + " · " + subject() + " · r" + saved.revision);
    }
    function identityFields() {
      form.append(
        hint(
          installed
            ? t(
                "Gönderim yetkisi ancak yayın talebi uygulanınca değişir.",
                "Sending permissions change only after publication.",
              )
            : t(
                "Yeni uygulama kapalı başlar. Sonraki adımda göndericileri ve gerekli API kimliklerini önerin. Kurulumdan sonra yetkileri ayrıca onaylayın.",
                "New applications start closed. Propose senders and API credentials next. Approve rights separately after setup.",
              ),
        ),
        fields,
      );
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
          t(
            "Tüm alanları doldurun. Metinlerde harf, rakam, boşluk, nokta, alt çizgi, parantez ve tire kullanabilirsiniz.",
            "Complete every field. Text accepts letters, numbers, spaces, periods, underscores, parentheses and hyphens.",
          ),
        ),
      );
    }
    function permissionFields() {
      form.append(
        hint(
          t(
            "Uygulama kendi metnini veya HTML içeriğini gönderebilir. Şablon isteğe bağlıdır.",
            "Applications can supply their own text or HTML. Templates are optional.",
          ),
        ),
      );
      const currentSenders = inv.messaging?.senders ?? [];
      for (const x of currentSenders)
        form.append(fact(x.profile, senderSummary(x)));
      if (s.provision) {
        form.append(
          button(t("Kurulu ayarları kullan", "Use installed settings"), () => {
            if (dedicated) s.provision = installedPlan();
            else delete s.provision;
            invalidSetup = false;
            setDirty(true);
            step(1);
          }),
        );
        provisioning();
      } else {
        form.append(
          button(t("Kurulum değişikliği öner", "Propose setup changes"), () => {
            s.provision = installedPlan();
            if (!s.provision.senders.length)
              s.provision.senders.push({
                profile: "",
                address: "",
                class: dedicated ? "marketing" : "notification",
              });
            setDirty(true);
            step(1);
            form.querySelector('[name="new-profile"]')?.focus();
          }),
        );
      }
      if (copiesAllowed() || s.copies) {
        const l = el(
          "label",
          t("Birden fazla alıcıya izin ver", "Allow multiple recipients"),
        );
        const c = el("input");
        c.type = "checkbox";
        c.checked = s.copies;
        c.onchange = () => {
          s.copies = c.checked;
          c.disabled = !copiesAllowed();
          setDirty(true);
        };
        l.prepend(c);
        form.append(l);
      }
    }
    const requiredRoute = {
      development: "sink",
      production: "ses-production",
    }[env];
    const commercialRoute = inv.routes.includes(requiredRoute)
      ? requiredRoute
      : undefined;
    function provisioning() {
      form.append(
        h(t("Kurulum talebi", "Setup request")),
        hint(
          t(
            "Profilleri aynı uygulamada gruplayın. Her adres ayrıca doğrulanır. Kaydı oluşturmak erişim vermez.",
            "Group profiles under one application. Each address needs verification. Saving grants no access.",
          ),
        ),
      );
      const note = el("p", commercialHint, "hint");
      note.setAttribute("role", "status");
      note.hidden = true;
      form.append(note);
      const addSender = () => {
        s.provision ??= {
          rights: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
          ],
          senders: [],
        };
        s.provision.senders.push({
          profile: "",
          address: "",
          class:
            dedicated || s.provision.senders[0]?.class === "marketing"
              ? "marketing"
              : "notification",
        });
        setDirty(true);
        step(installed ? 1 : 2);
        form
          .querySelectorAll('[name="new-profile"]')
          .item(s.provision.senders.length - 1)
          ?.focus();
      };
      const plan = s.provision;
      for (const [i, row] of (plan?.senders ?? []).entries()) {
        const group = el("fieldset");
        group.append(el("legend", t("Gönderici ", "Sender ") + (i + 1)));
        const grid = box("app-fields");
        const input = (label, key, widget) => {
          widget.name = "new-" + key;
          widget.value = row[key];
          widget.required = true;
          widget.oninput = () => {
            row[key] = widget.value;
            setDirty(true);
            validate();
          };
          const wrap = el("label", label);
          wrap.append(widget);
          grid.append(wrap);
        };
        const profile = el("input");
        profile.placeholder = "updates";
        profile.maxLength = 64;
        profile.title = t(
          "Küçük harfle başlayın. Küçük harf, rakam, alt çizgi ve tire kullanın.",
          "Start with a lowercase letter. Use lowercase letters, digits, underscores and hyphens.",
        );
        profile.pattern = String.raw`[a-z][a-z0-9_\-]{0,63}`;
        input(t("Profil", "Profile"), "profile", profile);
        const address = el("input");
        address.type = "email";
        // Native email accepts local domains and consecutive dots. Match the proposal's Zod email grammar.
        address.pattern = String.raw`(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+\-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}`;
        address.title = t(
          "Tam alan adıyla e-posta adresi girin.",
          "Enter an email address with a complete domain name.",
        );
        address.maxLength = 254;
        address.placeholder = "mail@example.org";
        input(t("Gönderici adresi", "Sender address"), "address", address);
        input(
          t("Teslimat sınıfı", "Delivery class"),
          "class",
          select(
            Object.entries(deliveryClasses).filter(([kind]) =>
              installed
                ? (kind === "marketing") === !!dedicated
                : kind !== "marketing" || !!commercialRoute,
            ),
            t("Teslimat sınıfı", "Delivery class"),
          ),
        );
        group.append(
          grid,
          button(t("Göndericiyi kaldır", "Remove sender"), () => {
            plan.senders.splice(i, 1);
            if (!plan.senders.length) {
              delete s.provision;
              invalidSetup = false;
            }
            setDirty(true);
            step(installed ? 1 : 2);
          }),
        );
        form.append(group);
      }
      form.append(button(t("+ Gönderici ekle", "+ Add sender"), addSender));
      if (!plan) {
        invalidSetup = false;
        return;
      }
      form.append(
        h(t("Gerekli API kimlikleri", "Requested API credentials")),
        hint(
          t(
            "Her işlem kendi anahtarını kullanır. Anahtarlar yalnız iş yüküne teslim edilir.",
            "Each operation uses a separate key. Keys are delivered only to the workload.",
          ),
        ),
      );
      const options = [];
      for (const k of [
        "messages.write",
        "messages.read",
        "messages.cancel",
        "events.read",
        "templates.manage",
      ]) {
        const input = el("input");
        input.type = "checkbox";
        input.checked = plan.rights.includes(k);
        input.value = k;
        options.push(input);
        input.onchange = () => {
          plan.rights = input.checked
            ? [...plan.rights, k]
            : plan.rights.filter((v) => v !== k);
          setDirty(true);
          validate();
        };
        const label = el("label", rights[k] + " · " + k, "permission");
        label.prepend(input);
        form.append(label);
      }
      function setupProblem(commercial, mixed, missing) {
        if (!commercial) return "";
        if (!commercialRoute)
          return t(
            "Bu ortam ticari gönderimi desteklemiyor.",
            "Commercial delivery is unavailable in this environment.",
          );
        if (s.route !== commercialRoute)
          return (
            t(
              "Ticari gönderim için gereken rota · ",
              "Required commercial route · ",
            ) + routeName(commercialRoute)
          );
        if (mixed)
          return t(
            "Ticari ve işlemsel profilleri ayrı uygulamalarda tanımlayın.",
            "Separate commercial and service profiles into different applications.",
          );
        if (missing.length)
          return (
            t("Eksik yetkiler · ", "Missing permissions · ") +
            missing.map((k) => rights[k]).join(", ")
          );
        return "";
      }
      function validate() {
        const commercial = plan.senders.some((x) => x.class === "marketing");
        note.hidden = !commercial;
        const mixed =
          commercial && plan.senders.some((x) => x.class !== "marketing");
        const missing = commercial
          ? commercialRights.filter((k) => !plan.rights.includes(k))
          : [];
        const route = form.querySelector('[name="delivery-route"]');
        for (const option of route?.options ?? [])
          option.disabled = commercial && option.value !== commercialRoute;
        const problem = setupProblem(commercial, mixed, missing);
        const routeError = commercial && route && s.route !== commercialRoute;
        route?.setCustomValidity(routeError ? problem : "");
        const text = problem || commercialHint;
        if (note.textContent !== text) note.textContent = text;
        note.className = problem ? "attention" : "hint";
        const seen = new Set();
        form.querySelectorAll('[name="new-address"]').forEach((field, i) => {
          const row = plan.senders[i];
          const k = row.profile + "/" + row.address.toLowerCase();
          field.setCustomValidity(
            seen.has(k)
              ? t(
                  "Aynı profil ve adres zaten var.",
                  "This profile and address already exist.",
                )
              : "",
          );
          seen.add(k);
        });
        const permissionError = routeError ? "" : problem;
        for (const option of options) option.setCustomValidity("");
        const problemField =
          options.find((option) => option.value === missing[0]) ?? options[0];
        problemField.setCustomValidity(
          plan.rights.length
            ? permissionError
            : t("En az bir işlem seçin.", "Select at least one operation."),
        );
        invalidSetup = !!form.querySelector(":invalid");
      }
      validate();
      return validate;
    }
    function deliveryFields() {
      const validateRoute = !installed ? provisioning() : undefined;
      if (installed && !inv.routes.includes("sink")) {
        const capacity = (v) =>
          v ? v.second + " / s · " + v.day + " / " + t("gün", "day") : "—";
        form.append(
          fact(
            t("Gerekli kapasite", "Required capacity"),
            capacity(inv.allocation),
          ),
          fact(
            t("Sağlayıcı tahsisi", "Provider allocation"),
            capacity(data.preview?.ceiling),
          ),
        );
      }
      if (installed) {
        form.append(
          hint(t("Her yetki için ayrı anahtar", "One credential per right")),
        );
        for (const key of s.keys.filter((k) => !selectable(k)))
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
        if (s.provision)
          form.append(
            hint(
              t(
                "Yalnızca kurulum talebinde seçilmiş ve doğrulanmış yetkiler kullanılabilir.",
                "Only verified rights selected in the setup request are available.",
              ),
            ),
          );
        for (const k of inv.keys.filter(selectable))
          check(
            "keys",
            k,
            box(
              "app-grant",
              el("strong", rights[k] ?? k),
              el("small", k, "mono"),
            ),
          );
      }
      if (user.management) {
        form.append(
          hint(t("Önerilen rota · ", "Proposed route · ") + routeName(s.route)),
        );
      } else {
        const route = select(
          inv.routes.map((x) => [x, routeName(x)]),
          t("Rota", "Route"),
        );
        route.name = "delivery-route";
        route.required = true;
        route.value = s.route;
        route.onchange = () => {
          s.route = route.value;
          setDirty(true);
          validateRoute?.();
        };
        const routeLabel = el("label", t("Gönderim rotası", "Delivery route"));
        routeLabel.append(route);
        form.append(routeLabel);
        validateRoute?.();
      }
      form.append(
        budget(s),
        hint(
          t(
            "Gönderim yalnız bağlantı ve yetki onayından sonra açılır.",
            "Delivery requires verified access and approval.",
          ),
        ),
      );
    }
    function reviewRights() {
      const additions = ["keys", "grants"].flatMap((k) =>
        s[k]
          .filter((v) => !baseline?.[k].includes(v))
          .map((v) => describe(k, [v])),
      );
      if (s.copies && !baseline?.copies) additions.push("CC / BCC");
      form.append(
        fact(
          t("Eklenen haklar", "Additional rights"),
          additions.join(" · ") || "—",
        ),
      );
      if (!baseline)
        form.append(
          hint(
            t(
              "İmzalı talep yok. Tüm seçimler yeni hak sayılır.",
              "No signed request. All selections count as new rights.",
            ),
          ),
        );
      if (status.stopped || status.paused)
        form.append(
          el(
            "strong",
            t(
              "Erişim veya gönderim durdurulmuş. Bu kayıt durdurmayı kaldırmaz.",
              "Access or sending is on hold. Saving will not lift it.",
            ),
            "attention",
          ),
        );
    }
    function reviewFields() {
      form.append(
        box("row", h(s.name), el("span", routeName(s.route), "tag")),
        box(
          "app-grid",
          ...["purpose", "team", "backup"].map((k) => fact(labels[k], s[k])),
        ),
        fact(labels.apiVersion, "v2"),
        budget(s),
      );
      if (installed) {
        for (const key of ["keys", "copies"])
          form.append(fact(labels[key], describe(key, s[key])));
      }
      if (s.provision)
        form.append(fact(labels.provision, describe("provision", s.provision)));
      form.append(fact(t("Hedef ortam", "Target environment"), subject()));
      if (installed) reviewRights();
      const compare = baseline ?? item?.spec;
      if (compare) {
        const changes = [
          ...new Set([...Object.keys(s), ...Object.keys(compare)]),
        ].filter((k) => JSON.stringify(s[k]) !== JSON.stringify(compare[k]));
        form.append(
          el(
            "strong",
            t("Değişen alanlar · ", "Changed fields · ") + changes.length,
          ),
        );
        for (const k of changes)
          form.append(
            fact(
              labels[k],
              describe(k, compare[k]) + " → " + describe(k, s[k]),
            ),
          );
      }
      form.append(
        el(
          "p",
          installed
            ? t(
                "Bu talep gönderimi açmaz. Kuyruktaki mesajlar mevcut rotayı kullanır.",
                "This request does not enable sending. Queued messages retain their route.",
              )
            : t(
                "Kayıt kapalı oluşturulur. Kurulum ekibi ilk yönetici erişimini tanımlar. Erişim ve gönderim kapalı kalır.",
                "Creates a closed application. The setup team provisions administrator access. Access and sending stay off.",
              ),
          "hint",
        ),
      );
    }
    function checkSubmission(i, next) {
      if (
        i === 3 &&
        installed &&
        dedicated &&
        (!s.provision || commercialRights.some((k) => !s.keys.includes(k)))
      ) {
        next.disabled = true;
        const absent = commercialRights.filter((k) => !inv.keys.includes(k));
        form.append(
          el(
            "p",
            absent.length
              ? t(
                  "Etkin kimlik eksik. İmzalı bakımda bu yetkileri kurup durumu yenileyin · ",
                  "No active credential. Provision these rights during signed maintenance and refresh · ",
                ) + absent.map((k) => rights[k]).join(", ")
              : t(
                  "İçerik ve gönderici adımında ticari profilleri belirtin. Yetkiler ve bütçe adımında gönderme, durum, iptal ve olay okuma haklarını seçin.",
                  "List commercial profiles under Content and sender. Select send, status, cancellation and event permissions under Rights and budget.",
                ),
            "attention",
          ),
        );
      }
      if (i === 3 && needsSetup()) {
        next.disabled = true;
        form.append(
          el(
            "p",
            t(
              "Taslağı kaydedin. Yayın talebinden önce önerilen göndericiler ve API kimlikleri kurulup doğrulanmalıdır.",
              "Save the draft. Proposed senders and API credentials must be installed and verified before requesting publication.",
            ),
            "attention",
          ),
        );
      }
      if (i === 3 && installed && !s.keys.length) {
        form.append(
          el(
            "p",
            t("En az bir API yetkisi seçin.", "Select at least one API right."),
            "attention",
          ),
        );
        next.disabled = true;
      }
      if (i === 3 && installed && !inv.routes.includes("sink")) {
        if (unready()) {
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
      if (next.disabled) {
        const blockers = Array.from(
          form.querySelectorAll(".attention"),
          (node, index) => (node.id = "app-blocker-" + index),
        );
        next.setAttribute("aria-describedby", blockers.join(" "));
        const first = form.querySelector(".attention");
        if (first) first.tabIndex = 0;
      }
    }
    function step(i) {
      const index = order.indexOf(i);
      current.textContent = subject();
      progress.replaceChildren(
        ...order.map((id, n) => {
          const li = el("li");
          li.append(
            el("span", n < index ? "✓" : String(n + 1)),
            el("b", pages[id]),
          );
          li.setAttribute("aria-label", n + 1 + " · " + pages[id]);
          if (id === i) li.setAttribute("aria-current", "step");
          return li;
        }),
      );
      title.textContent = index + 1 + " / " + order.length + "  ·  " + pages[i];
      title.tabIndex = -1;
      form.replaceChildren(
        title,
        hint(
          [
            t(
              "Bu ad ve ekip bilgileri, kaydı diğer uygulamalardan ayırt etmenizi sağlar.",
              "Identify the application by its name and owning team.",
            ),
            t(
              "Yalnız ihtiyaç duyulan işlemleri seçin.",
              "Select the operations the application needs.",
            ),
            t(
              "Ürün izinlerini ve gönderim profilini doğrulayın.",
              "Check product permissions and the sending profile.",
            ),
            t(
              "Uygulama ve ortamı son kez kontrol edin. Kayıt tek başına gönderimi açmaz.",
              "Verify the application and environment. Saving alone does not enable delivery.",
            ),
          ][i],
        ),
      );
      fields = box("app-fields");
      if (i === 0) identityFields();
      if (i === 1 && installed) permissionFields();
      if (i === 2) deliveryFields();
      if (i === 3) reviewFields();
      if (invalid() && i !== 2) form.append(el("p", stale, "attention"));
      const foot = box("app-actions app-foot");
      if (i)
        foot.append(button(t("Geri", "Back"), () => step(order[index - 1])));
      const draftButton = button(t("Taslak kaydet", "Save draft"), () =>
        save(false),
      );
      draftButton.disabled = held;
      foot.append(draftButton);
      if (held) {
        form.append(hint(publicationHold));
        foot.append(
          button(
            t("Kilidi yeniden kontrol et", "Recheck publication lock"),
            async () => {
              const fresh = await command("controls");
              if (fresh.head && fresh.head.unexpired !== false)
                return notice(publicationHold, true);
              if (
                fresh.revision !== status.revision ||
                fresh.head?.generation !== head?.generation
              )
                return notice(stale, true);
              held = false;
              step(i);
            },
          ),
        );
      }
      const finalLabel = installed
        ? t("Yayın talebi kaydet", "Request publication")
        : t("Kapalı oluştur", "Create closed");
      const next = el(
        "button",
        i === 3 ? finalLabel : t("İleri", "Next"),
        "primary",
      );
      checkSubmission(i, next);
      if (held && i === 3) next.disabled = true;
      next.type = "submit";
      foot.append(next);
      form.append(foot);
      form.onsubmit = (e) => {
        e.preventDefault();
        ui.run(() => (i === 3 ? save(true) : step(order[index + 1])));
      };
      title.focus({ preventScroll: true });
      formHead.scrollIntoView({ block: "nearest" });
    }
    step(0);
  }
}
