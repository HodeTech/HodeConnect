// A single saved revision covers all addresses. Never send a draft to a provider.
function effective(config, sender) {
  const rules = config.overrides.filter((x) => x.profile === sender.profile);
  return (
    rules.find((x) => x.slot === sender.slot)?.use ??
    rules.find((x) => !x.slot)?.use ??
    config.primary
  );
}
function configKey(config) {
  const copy = structuredClone(config);
  copy.zoho?.senders.sort();
  copy.overrides.sort((a, b) =>
    (a.profile + "/" + (a.slot ?? "")).localeCompare(
      b.profile + "/" + (b.slot ?? ""),
    ),
  );
  return JSON.stringify(copy);
}
export function providerWorkspace(ui, time, commercial = false) {
  const {
    t,
    el,
    box,
    button,
    select,
    command,
    confirmChange,
    notice,
    setDirty,
  } = ui;
  const root = box("stack provider-workspace");
  const title = t("E-posta sağlayıcıları", "Email providers");
  const hint = (text) => el("p", text, "caption");
  const label = (name, input) => {
    const field = el("label", name);
    field.append(input);
    return field;
  };
  const alert = (text) => el("p", text, "provider-alert");
  const gaps = {
    class: t(
      "Bu gönderim sınıfı henüz doğrulanmadı",
      "This delivery class is not qualified",
    ),
    copies: t(
      "Çoklu alıcı ve kopya desteği gerekli",
      "Requires multiple recipients and copies",
    ),
    files: t("Dosya desteği gerekli", "Requires file support"),
    unsubscribe: t(
      "Tek tıkla abonelikten çıkma gerekli",
      "Requires one-click unsubscribe",
    ),
    sender: t("Gönderici doğrulaması eksik", "Sender verification needed"),
  };
  const number = (n) => n.toLocaleString(t("tr-TR", "en-US"));
  const money = (n) =>
    number(BigInt(n) / 1000000n) +
    t(",", ".") +
    String(BigInt(n) % 1000000n).padStart(6, "0") +
    " USD";
  let report,
    draft,
    days = 7,
    changed = false,
    chosen;
  const heading = el("h2", title);
  heading.tabIndex = -1;
  const body = box("stack");
  // The dialog and notices live outside this subtree. Keep the editor locked
  // through confirmation, command, session refresh and authoritative reload.
  async function exclusive(work) {
    const previous = root.inert;
    root.inert = true;
    try {
      return await work();
    } finally {
      root.inert = previous;
    }
  }
  const reload = button(t("Durumu yenile", "Refresh status"), async () => {
    if (changed && !ui.leave()) return;
    await load();
    heading.focus();
  });
  root.append(box("bar", heading, reload), body);
  function name(id) {
    if (id === "hold") return t("Beklet", "Hold");
    if (id === "zoho" || id === "zoho-test")
      return report.synthetic
        ? t("Zoho CPaaS · prova", "Zoho CPaaS · rehearsal")
        : "Zoho CPaaS";
    return report.synthetic ? t("Yerel alıcı", "Local sink") : "Amazon SES";
  }
  const count = (config, id) =>
    report.senders.filter((x) => effective(config, x) === id).length;
  const locked = () => ui.readonly || report.locked || report.outdated;
  const matches = (s) => draft.zoho?.senders.includes(s.slot) && !s.gaps.length;
  function optionList(inherit) {
    return [
      ...(inherit ? [["", inherit]] : []),
      ["primary", name("primary")],
      ...(!commercial && draft.zoho && !report.alternative?.testOnly
        ? [["zoho", name("zoho")]]
        : []),
      ...(commercial ? [] : [["hold", t("Gönderimi beklet", "Hold delivery")]]),
    ];
  }
  function routeInput(profile, sender) {
    const id = sender?.slot;
    const description = sender ? sender.address + " · " + profile : profile;
    const options = optionList(
      sender
        ? t("Profil ayarı", "Use profile")
        : t("Uygulama ayarı", "Use application"),
    );
    const field = select(options, description, (value) => {
      draft.overrides = draft.overrides.filter(
        (x) => x.profile !== profile || x.slot !== id,
      );
      if (value)
        draft.overrides.push({ profile, ...(id && { slot: id }), use: value });
      render(description);
    });
    field.value =
      draft.overrides.find((x) => x.profile === profile && x.slot === id)
        ?.use ?? "";
    if (sender && !matches(sender)) {
      const option = Array.from(field.options).find((x) => x.value === "zoho");
      if (option && field.value !== "zoho") option.disabled = true;
    }
    field.disabled = locked();
    return field;
  }
  function senderRow(s, profile) {
    const before = effective(report.config, s),
      after = effective(draft, s);
    const problem = after === "zoho" && !matches(s);
    const source = box(
      "provider-text",
      el("b", s.address),
      el(
        "small",
        (before === after
          ? t("Etkin · ", "Current · ")
          : t("Değişecek · ", "Will change · ")) +
          name(before) +
          (before === after ? "" : " → " + name(after)),
      ),
    );
    if (s.gaps.length && report.alternative)
      source.append(hint("Zoho · " + s.gaps.map((x) => gaps[x]).join(" · ")));
    else if (problem)
      source.append(
        alert(
          t(
            "Bu adres için Zoho izni ekleyin veya başka bir rota seçin.",
            "Allow Zoho for this sender or select a different route.",
          ),
        ),
      );
    const row = box(
      "provider-line provider-sender",
      source,
      routeInput(profile, s),
    );
    if (problem) row.classList.add("provider-invalid");
    return row;
  }
  function rules() {
    if (commercial)
      return box(
        "card",
        el("h3", t("Gönderim kuralları", "Routing rules")),
        hint(
          t(
            "Ticari gönderim yalnızca birincil rotayı kullanır. Gönderimi duraklatmak için Genel bakış sekmesini kullanın.",
            "Commercial mail uses only the primary route. Pause delivery from Overview.",
          ),
        ),
      );
    const baseLabel = t("Uygulama varsayılanı", "Application default");
    const base = select(optionList(), baseLabel, (value) => {
      draft.primary = value;
      render(baseLabel);
    });
    base.value = draft.primary;
    base.disabled = locked();
    const section = box(
      "card",
      box(
        "provider-line",
        box(
          "provider-text",
          el("h3", t("Gönderim kuralları", "Routing rules")),
          hint(
            t(
              "Önce adres, sonra profil, ardından uygulama ayarı kullanılır.",
              "Address rules take priority over profile rules and the application default.",
            ),
          ),
        ),
        label(baseLabel, base),
      ),
    );
    for (const profile of new Set(report.senders.map((x) => x.profile))) {
      const list = report.senders.filter((x) => x.profile === profile);
      const group = box(
        "provider-group",
        box(
          "provider-line",
          el("strong", t("Profil · ", "Profile · ") + profile),
          routeInput(profile),
        ),
      );
      for (const s of list) {
        group.append(senderRow(s, profile));
      }
      section.append(group);
    }
    return section;
  }
  function connectionStatus(id, added, total) {
    if (!added) return t("Eklenmedi", "Not added");
    if (total) return t("Kullanımda", "In use");
    if (id === "zoho" && !report.config.zoho) return t("Taslak", "Draft");
    return t("Bağlı", "Added");
  }
  function tlsStatus(id) {
    const ok = id === "primary" ? report.sesTls : report.zohoTls;
    if (ok === null)
      return hint(t("Güncel TLS kontrolü yok.", "No current TLS check."));
    const message = ok
      ? t("TLS bağlantısı doğrulandı", "TLS connection verified")
      : t("TLS bağlantısı başarısız", "TLS connection failed");
    return (ok ? hint : alert)(message + " · " + time(report.tlsAt));
  }
  function card(id, connection) {
    const added = id === "primary" || !!draft.zoho;
    const total = count(report.config, id);
    const titleLine = box(
      "bar",
      el("h3", name(id)),
      el("span", connectionStatus(id, added, total), added ? "tag" : "caption"),
    );
    const node = box("card provider-account", titleLine);
    if (!connection) {
      node.append(
        hint(
          t(
            "Zoho eklemek için bu uygulamanın imzalı kurulumunda hesap, bölge, doğrulanmış gönderenler ve olay girişi tanımlanmalı.",
            "To add Zoho, provision an account, region, verified senders and event intake in this application’s signed installation.",
          ),
        ),
      );
      return node;
    }
    const { tariff, region, second, day } = connection;
    node.append(
      hint(
        (region === "local"
          ? t("Ağsız test", "Offline")
          : region.toUpperCase()) +
          " · " +
          total +
          t(" etkin adres", " active senders"),
      ),
    );
    if (!report.synthetic) node.append(tlsStatus(id));
    const rates = el("details");
    rates.append(
      el("summary", t("Tarife ve kapasite", "Price and capacity")),
      hint(
        t("Alıcı başına ", "Per recipient ") +
          money(tariff.recipientMicros) +
          " + " +
          money(tariff.kibMicros) +
          " / KiB",
      ),
      hint(
        tariff.revision +
          " · " +
          number(second) +
          " / s · " +
          number(day) +
          " / 24 h",
      ),
    );
    node.append(rates);
    if (id === "primary") return node;
    return configureZoho(node, connection);
  }
  function configureZoho(node, connection) {
    if (connection.testOnly)
      node.append(
        alert(
          t(
            "Yalnız sabit alıcıya test onaylı. Ürün trafiği kapalı.",
            "Approved for a fixed test recipient only. Product traffic is disabled.",
          ),
        ),
      );
    if (connection.expires)
      node.append(
        hint(t("Onay sonu · ", "Approval ends · ") + time(connection.expires)),
      );
    if (!report.ready || report.delayed)
      node.append(
        alert(
          t(
            "Zoho gönderimi durdu. Onay süresini ve geri bildirim girişini kontrol edin.",
            "Zoho sending is held. Check approval expiry and feedback intake.",
          ),
        ),
      );
    return connectionEditor(node);
  }
  function connectionEditor(node) {
    const eligible = report.senders.filter((x) => !x.gaps.length);
    if (!draft.zoho) {
      const add = button(t("+ Sağlayıcı ekle", "+ Add provider"), () => {
        draft.zoho = {
          name: "Zoho CPaaS",
          senders: eligible.map((x) => x.slot),
        };
        render(t("Bağlantı adı", "Connection name"));
      });
      add.disabled = locked() || !eligible.length;
      node.append(add);
      if (!eligible.length)
        node.append(
          hint(
            t(
              "Uygun adres yok. Aşağıdaki gönderim kurallarını inceleyin.",
              "No compatible sender. See routing rules below.",
            ),
          ),
        );
    } else {
      const details = el("details");
      details.open = !report.config.zoho;
      const input = el("input");
      input.value = draft.zoho.name;
      input.maxLength = 48;
      const field = t("Bağlantı adı", "Connection name");
      input.setAttribute("aria-label", field);
      input.disabled = locked();
      input.oninput = () => {
        draft.zoho.name = input.value;
        updateReview();
      };
      details.append(
        el("summary", t("Yapılandır · ", "Configure · ") + draft.zoho.name),
        label(field, input),
        hint(t("İzinli göndericiler", "Allowed senders")),
      );
      for (const s of eligible) {
        const tick = el("input");
        tick.type = "checkbox";
        tick.checked = matches(s);
        tick.disabled = locked();
        tick.onchange = () => {
          draft.zoho.senders = draft.zoho.senders.filter((x) => x !== s.slot);
          if (tick.checked) draft.zoho.senders.push(s.slot);
          render();
          const opened = body.querySelector(
            ".provider-account + .provider-account details:last-child",
          );
          if (opened) opened.open = true;
          body
            .querySelectorAll('input[type="checkbox"]')
            [eligible.indexOf(s)]?.focus();
        };
        const item = label(s.profile + " · " + s.address, tick);
        item.className = "provider-tick";
        details.append(item);
      }
      const used =
        draft.primary === "zoho" ||
        draft.overrides.some((x) => x.use === "zoho");
      const detach = button(
        t("Uygulamadan ayır", "Detach from application"),
        () => {
          draft.zoho = null;
          render();
          focusReview();
        },
      );
      detach.disabled = locked() || used;
      details.append(
        hint(
          used
            ? t(
                "Bağlantıyı ayırmak için önce Zoho kullanan kuralları değiştirin.",
                "Change rules using Zoho before detaching.",
              )
            : t(
                "Ayırma önceki iletileri etkilemez. Kurulu hesabı yeniden ekleyebilirsiniz.",
                "Existing messages retain their route. You can add this account again.",
              ),
        ),
        detach,
      );
      node.append(details);
    }
    return node;
  }
  const review = box("card provider-review");
  review.tabIndex = -1;
  function focusReview() {
    const target = review.hidden ? heading : review;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }

  function updateReview() {
    changed = configKey(draft) !== configKey(report.config);
    setDirty(changed);
    review.hidden = !changed && !report.stale;
    const changes = report.senders.filter(
      (x) => effective(report.config, x) !== effective(draft, x),
    );
    const incompatible = report.senders.filter(
      (x) => effective(draft, x) === "zoho" && !matches(x),
    );
    const invalid =
      draft.zoho &&
      (!draft.zoho.senders.length ||
        !/^[\p{L}\p{M}\p{N} ._()-]+$/u.test(draft.zoho.name.trim()));
    const waiting =
      (!report.ready || report.delayed) &&
      (report.stale ? report.senders : changes).some(
        (x) => effective(draft, x) === "zoho",
      );
    const save = button(
      t("Değişiklikleri uygula", "Apply changes"),
      () =>
        exclusive(async () => {
          const confirmation = await confirmChange(
            t("Sağlayıcı ayarlarını kaydet", "Save provider settings"),
            report.scope.split("/")[2] +
              " · v" +
              report.revision +
              " → v" +
              (report.revision + 1) +
              " · " +
              changes.length +
              t(" adres değişecek. ", " senders will change. ") +
              t(
                "Yeni iletiler bu ayarları kullanır. Bekletilen adreslerin eski işleri de bekler. Diğer işler özgün rotasında kalır.",
                "New submissions follow these settings. Holds also stop earlier jobs. Other jobs retain their original route.",
              ),
          );
          if (!confirmation) return;
          const response = await command("providerSave", {
            baseline: report.baseline,
            revision: report.revision,
            config: draft,
            ...confirmation,
          });
          if (!response.revision) throw new Error("Unconfirmed revision");
          setDirty(false);
          changed = false;
          const message =
            t("Sağlayıcı ayarları kaydedildi", "Provider settings saved") +
            " · v" +
            response.revision;
          notice(message);
          await load(message);
        }).finally(() => heading.focus()),
      "primary",
    );
    save.disabled =
      locked() ||
      incompatiblePlan(draft) ||
      !!incompatible.length ||
      !!invalid ||
      waiting;
    review.replaceChildren(
      el(
        "strong",
        t("Değişiklik özeti", "Review changes") +
          " · " +
          changes.length +
          t(" adres", " senders"),
      ),
      hint(
        t("Yeni gönderimler için ", "New mail · ") +
          (commercial ? ["primary"] : ["primary", "zoho", "hold"])
            .map((x) => name(x) + " " + count(draft, x))
            .join("  ·  "),
      ),
    );
    if (
      changes.length &&
      report.alternative &&
      changes.some((x) =>
        [effective(draft, x), effective(report.config, x)].includes("zoho"),
      )
    ) {
      const sample = (c) =>
        money(c.tariff.recipientMicros + c.tariff.kibMicros);
      review.append(
        hint(
          t("1 KiB için örnek gider", "Example cost for 1 KiB") +
            " · " +
            name("primary") +
            " " +
            sample(report.primary) +
            " · " +
            name("zoho") +
            " " +
            sample(report.alternative),
        ),
      );
    }
    if (incompatible.length)
      review.append(
        alert(
          t("Uyumsuz adresleri düzeltin", "Resolve incompatible senders") +
            " · " +
            incompatible.map((x) => x.profile + " / " + x.address).join(", "),
        ),
      );
    if (invalid)
      review.append(
        alert(
          t(
            "Bağlantı adını ve en az bir uygun adresi belirtin.",
            "Enter a valid connection name and select at least one compatible sender.",
          ),
        ),
      );
    if (waiting)
      review.append(
        alert(
          t(
            "Zoho bağlantısı hazır olduğunda tekrar deneyin.",
            "Retry once the Zoho connection is ready.",
          ),
        ),
      );
    review.append(
      box(
        "row",
        save,
        ...(!changed
          ? []
          : [
              button(t("Değişiklikleri at", "Discard changes"), () => {
                draft = structuredClone(report.config);
                render();
                heading.focus();
              }),
            ]),
      ),
    );
    for (const field of body.querySelectorAll(
      ".provider-tests button,.provider-days",
    ))
      field.disabled = changed || field.dataset.blocked === "true";
  }
  function tests() {
    const panel = box(
      "card provider-tests",
      el("h3", t("Bağlantı ve teslimat testi", "Connection and delivery test")),
    );
    if (commercial) {
      panel.append(
        hint(
          t(
            "Yalnız onaylı Amazon SES rotası kullanılabilir. Bağ etkinleştikten sonra yazıcıyla /v2/capabilities ve /v2/messages/validate üzerinden gönderici ve ayrılma bağlantısını doğrulayın. Gerçek teslimat ve DKIM kontrolü için ayrı operasyon onayı gerekir.",
            "Only the approved Amazon SES route is available. Once the binding is active, check the sender and unsubscribe link with the writer via /v2/capabilities and /v2/messages/validate. Live delivery and DKIM verification require separate operational approval.",
          ),
        ),
      );
    } else if (!report.testing) {
      panel.append(
        hint(
          t(
            "Test için bu uygulamaya özel bir test kimliği ve sabit alıcı tanımlayın.",
            "Provision a dedicated test identity and fixed recipient for this application.",
          ),
        ),
      );
    } else {
      const list = report.senders.flatMap((s) => {
        const route = effective(report.config, s);
        if (route === "hold") return [];
        const candidates = [
          { ...s, id: s.slot, target: route, alternate: false },
        ];
        if (matches(s) && report.alternative)
          candidates.push({
            ...s,
            id: s.slot + "-other",
            target: route === "zoho" ? "primary" : "zoho",
            alternate: true,
          });
        return candidates;
      });
      if (!list.length) {
        panel.append(
          hint(
            t(
              "Tüm adresler bekletiliyor. Test için bir adresi etkinleştirin.",
              "Every sender is on hold. Enable a sender to test.",
            ),
          ),
        );
      } else {
        const result = box("provider-text");
        result.setAttribute("role", "status");
        const picker = select(
          list.map((x) => [
            x.id,
            x.profile +
              " · " +
              x.address +
              " → " +
              name(x.target) +
              (x.alternate ? t(" (yalnız test)", " (test only)") : ""),
          ]),
          t("Test göndericisi", "Test sender"),
          (v) => {
            chosen = v;
            result.replaceChildren();
          },
        );
        if (list.some((x) => x.id === chosen)) picker.value = chosen;
        const check = button(
          t("Bağlantıyı kontrol et", "Check connection"),
          () => run(false),
        );
        const send = button(
          report.synthetic
            ? t("Sentetik test gönder", "Send synthetic test")
            : t("Gerçek test gönder", "Send live test"),
          () => run(true),
          "primary",
        );
        const syncTest = () => {
          const target = list.find((x) => x.id === picker.value)?.target;
          const blocked =
            locked() ||
            report.stale ||
            !target ||
            (target === "zoho" && (!report.ready || report.delayed));
          for (const b of [check, send]) {
            b.dataset.blocked = String(blocked);
            b.disabled = changed || blocked;
          }
        };
        picker.addEventListener("change", syncTest);
        syncTest();
        function run(deliver) {
          result.replaceChildren();
          return exclusive(() => checkRoute(deliver));
        }
        async function checkRoute(deliver) {
          const selected = list.find((x) => x.id === picker.value);
          const info =
            selected.profile +
            " · " +
            selected.address +
            " → " +
            name(selected.target);
          let confirmation = {};
          if (deliver)
            confirmation = await confirmChange(
              send.textContent,
              info +
                " · " +
                (report.synthetic
                  ? t(
                      "Yerel test kutusuna tek ileti gönderilecek.",
                      "One message goes to the local test mailbox.",
                    )
                  : t(
                      "Onaylı sabit alıcıya tek gerçek e-posta gönderilecek. Ücret oluşabilir.",
                      "One real email to the approved fixed recipient. Charges may apply.",
                    )),
            );
          if (!confirmation) return;
          const answer = await command(
            deliver ? "providerTest" : "providerCheck",
            {
              slot: selected.slot,
              alternate: selected.alternate,
              revision: report.revision,
              expiresAt:
                new Date(Date.now() + 300000).toISOString().slice(0, 19) + "Z",
              ...confirmation,
            },
          );
          if (deliver) {
            const id = answer.recipients?.[0]?.messageId;
            if (!id) {
              notice(
                answer.state === "pending"
                  ? t("İşlem bekliyor", "Operation pending")
                  : t("Test doğrulanamadı", "Test not confirmed"),
                true,
              );
              return;
            }
            const message =
              t(
                "Test kaydedildi. Teslimat sonucunu yenileyin.",
                "Test recorded. Refresh to see the delivery outcome.",
              ) +
              " · " +
              id;
            notice(message);
            await load(message);
          } else if (answer.valid && selected.id === picker.value)
            result.replaceChildren(
              el(
                "strong",
                t(
                  "API ve rota kontrolü geçti. E-posta gönderilmedi.",
                  "API and route checks passed. No email sent.",
                ),
              ),
            );
        }
        panel.append(
          hint(
            t(
              "Kontrol, API erişimini ve seçilen rotayı sınar. Diğer bağlantıyı test etmek uygulamanın trafiğini değiştirmez.",
              "Check API access and the selected route. Testing an alternative leaves application traffic unchanged.",
            ),
          ),
          label(t("Gönderici ve test rotası", "Sender and test route"), picker),
          box("row", check, send),
          result,
        );
      }
    }
    if (report.tests.length)
      panel.append(el("strong", t("Son testler", "Recent tests")));
    for (const test of report.tests)
      panel.append(
        box(
          "provider-line",
          box(
            "provider-text",
            el("small", time(test.at) + " · " + name(test.provider)),
            el("span", test.id, "mono"),
          ),
          el("strong", ui.stateText(test.state)),
        ),
      );
    return panel;
  }
  function usage() {
    const period = select(
      [1, 7, 30].map((d) => [
        String(d),
        t("Son " + d + " gün", "Last " + d + " days"),
      ]),
      t("Rapor dönemi", "Report period"),
      async (v) => {
        days = Number(v);
        await load();
      },
    );
    period.className = "provider-days";
    period.value = String(days);
    const panel = box(
      "card",
      box(
        "provider-line",
        el("h3", t("Kullanım ve teslimat", "Usage and delivery")),
        period,
      ),
      hint(
        t(
          "Dönemde kabul edilen iletiler ve son durumları. Teslim oranı, teslim kanıtı olanların sağlayıcı kabullerine oranıdır. Testler dahildir.",
          "Submissions in this period and their latest status. Delivery rate counts confirmed deliveries per provider acceptance. Includes tests.",
        ),
      ),
    );
    if (!report.totals.length)
      panel.append(
        hint(t("Bu dönemde ileti yok.", "No messages in this period.")),
      );
    for (const row of report.totals) {
      const metric = (a, b) =>
        box("provider-text", el("small", a), el("strong", b));
      const rate =
        row.accepted && !row.disputed
          ? (row.delivered / row.accepted).toLocaleString(t("tr-TR", "en-US"), {
              style: "percent",
              maximumFractionDigits: 1,
            })
          : "—";
      panel.append(
        box(
          "provider-group",
          el("b", name(row.provider)),
          box(
            "provider-metrics",
            metric(t("İleti", "Messages"), number(row.messages)),
            metric(
              t("Kabul / teslim", "Accepted / delivered"),
              row.accepted + " / " + row.delivered,
            ),
            metric(t("Teslim oranı", "Delivery rate"), rate),
            metric(
              t("Bekleyen / belirsiz", "Pending / unknown"),
              row.pending + " / " + row.unknown,
            ),
            metric(
              t("Tahmini gider", "Estimated spend"),
              row.disputed
                ? t("Mutabakat gerekli", "Reconcile")
                : money(row.debit),
            ),
            metric(t("Rezervasyon", "Reserved"), money(row.held)),
          ),
          box(
            "provider-breakdown",
            ...[
              [t("Deneme", "Attempts"), row.attempts],
              [t("Başarısız", "Failed"), row.failed],
              [t("Engellenen", "Suppressed"), row.suppressed],
              [t("Geri dönen", "Bounced"), row.bounces],
              [t("Şikâyet", "Complaints"), row.complaints],
              [t("Süresi dolan", "Expired"), row.expired],
              [t("İptal", "Cancelled"), row.cancelled],
              [t("Mutabakat bekleyen", "Disputed"), row.disputed],
            ].map(([key, value]) => el("span", key + " · " + number(value))),
          ),
          hint(
            t("Ortalama teslim süresi", "Mean delivery time") +
              " · " +
              (row.latency === null ? "—" : number(row.latency) + " ms") +
              " · " +
              t("En eski açık sonuç", "Oldest outstanding outcome") +
              " · " +
              number(row.oldest) +
              " s",
          ),
        ),
      );
    }
    return panel;
  }
  function render(focus) {
    const status = box(
      "bar",
      el(
        "span",
        report.synthetic
          ? t("Prova · Gerçek e-posta gönderilmez", "Rehearsal · No real mail")
          : t("Üretim · Gerçek gönderim", "Production · Live delivery"),
        report.synthetic ? "tag" : "tag stale",
      ),
      el("small", "v" + report.revision + " · " + time(report.checkedAt)),
    );
    if (report.previous && !incompatiblePlan(report.previous) && !locked())
      status.append(
        button(t("Önceki ayarları getir", "Restore previous settings"), () => {
          if (changed && !ui.leave()) return;
          draft = structuredClone(report.previous);
          render();
          focusReview();
        }),
      );
    const open = [...body.querySelectorAll("details")].map((d) => d.open);
    body.replaceChildren(status);
    if (locked())
      body.append(
        alert(
          t(
            "Değişiklikler kilitli. Uygulama durumunu, yetkinizi ve kurulum sürümünü kontrol edin.",
            "Changes locked. Check application status, access and installation version.",
          ),
        ),
      );
    if (report.stale || incompatiblePlan(draft))
      body.append(
        alert(
          t(
            "Kurulum değişti. Rotaları yeniden doğrulayın.",
            "Installation changed. Revalidate the routes.",
          ),
        ),
        button(t("Temel bağlantıyı öner", "Propose primary only"), () => {
          if (changed && !ui.leave()) return;
          draft = { primary: "primary", overrides: [], zoho: null };
          render();
          focusReview();
        }),
      );
    if (report.quarantine)
      body.append(
        alert(
          t("İncelenecek geri bildirim · ", "Feedback to review · ") +
            report.quarantine,
        ),
      );
    const links = box("tools section-links");
    const accounts = box(
      commercial ? "stack" : "provider-pair",
      card("primary", report.primary),
      ...(commercial ? [] : [card("zoho", report.alternative)]),
    );
    const routing = rules(),
      probe = tests(),
      costs = usage();
    for (const [caption, target] of [
      [t("Bağlantılar", "Connections"), accounts],
      [t("Kurallara git", "Go to rules"), routing],
      [
        commercial
          ? t("Doğrulama adımları", "Verification steps")
          : t("Testlere git", "Go to tests"),
        probe,
      ],
      [t("Performansa git", "Go to performance"), costs],
    ]) {
      target.tabIndex = -1;
      links.append(
        button(caption, () => {
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "start" });
        }),
      );
    }
    body.append(links, accounts, routing, review, probe, costs);
    body.querySelectorAll("details").forEach((d, i) => {
      if (open[i]) d.open = true;
    });
    updateReview();
    if (focus)
      Array.from(body.querySelectorAll("[aria-label]"))
        .find((e) => e.getAttribute("aria-label") === focus)
        ?.focus();
  }
  function load(saved) {
    return exclusive(() => refresh(saved));
  }
  function incompatiblePlan(config) {
    return (
      commercial &&
      (config.zoho ||
        config.primary !== "primary" ||
        config.overrides.some((x) => x.use !== "primary"))
    );
  }
  async function refresh(saved) {
    body.setAttribute("aria-busy", "true");
    try {
      report = await command("providers", { days });
      draft = structuredClone(report.config);
      changed = false;
      render();
    } catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      body.replaceChildren(
        alert(
          (saved ? saved + ". " : "") +
            t(
              "Güncel durum okunamadı. Durumu yenileyin.",
              "Unable to read the latest status. Refresh to retry.",
            ),
        ),
      );
    } finally {
      body.removeAttribute("aria-busy");
    }
  }
  return {
    root,
    load,
    leave() {
      if (changed && !ui.leave()) return false;
      changed = false;
      setDirty(false);
      return true;
    },
  };
}
