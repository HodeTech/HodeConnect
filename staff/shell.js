const $ = (s) => document.querySelector(s);
const icon = (key) => {
  const paths = {
    dashboard: "M3 3h7v7H3z M14 3h7v10h-7z M3 14h7v7H3z M14 17h7v4h-7z",
    usage: "M3 18l6-7 4 4 8-11 M3 21h18",
    studio: "M2 6h20v13H2z M2 6l10 8L22 6",
    members:
      "M16 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M16 4q6 3 0 6 M18 13q4 1 4 7",
    audit: "M3 12a9 9 0 1 0 2-6L3 9 M3 4v5h5 M12 7v5l4 2",
    account:
      "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M5 19q7-11 14 0",
    approvals: "M20 11v9H4V4h11 M9 10l4 4L22 4",
    find: "M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 15l6 6",
    finance: "M3 6h17v14H3z M3 6l14-3v3 M20 11h-6v5h6 M16 13.5h1",
    report: "M4 20V9 M12 20V4 M20 20v-7",
    library: "M4 3h16v18H4z M4 9h16 M10 9v12",
    controls: "M4 4v16 M12 4v16 M20 4v16 M1 9h6 M9 16h6 M17 7h6",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", paths[key]);
  svg.append(path);
  return svg;
};

export function shell({ t, el, box, button }) {
  const title = (name) =>
    ({
      dashboard: t("Genel görünüm", "Dashboard"),
      usage: t("Kullanım", "Usage"),
      studio: t("E-posta stüdyosu", "Email studio"),
      members: t("Kullanıcılar", "People"),
      finance: t("Finans", "Finance"),
      approvals: t("Rol talepleri", "Role requests"),
      audit: t("Erişim geçmişi", "Access history"),
      account: t("Hesabım", "My account"),
      controls: t("Uygulamalar", "Applications"),
      report: t("Teslimat", "Delivery"),
      library: t("Şablonlar", "Templates"),
      find: t("Mesaj takibi", "Message tracking"),
    })[name];
  function role(key) {
    return (
      {
        self: t("Kendi hesabı", "Own account"),
        admin: t("Yönetici", "Administrator"),
        approver: t("Onaycı", "Approver"),
        support: t("Destek", "Support"),
        operations: t("Operasyon", "Operations"),
        finance: t("Finans", "Finance"),
        editor: t("Editör", "Editor"),
      }[key] ?? t("Rol yok", "No role")
    );
  }
  function person(item) {
    return box(
      "who",
      el("span", item.label.slice(0, 1).toLocaleUpperCase(), "avatar"),
      box(
        "name",
        el("strong", item.label),
        ...(item.id ? [el("small", item.id.slice(0, 8), "mono")] : []),
      ),
    );
  }

  function render(user, screens, navigate, subtitle) {
    const scope = $("#scope");
    scope.replaceChildren();
    if (!user.scope)
      scope.append(
        screens.includes("dashboard")
          ? t("Tüm uygulamalar", "All applications")
          : t("Kapsam seçimi", "Select application"),
      );
    else {
      if (user.scope.endsWith("/production")) scope.append("⚠ ");
      const path = el("span");
      for (const [i, segment] of user.scope.split("/").entries()) {
        if (i) path.append("/", el("wbr"));
        path.append(segment);
      }
      scope.append(path);
    }
    if (user.readonly) $("#scope").append(t(" · Salt okunur", " · Read only"));
    $("#scope").classList.toggle(
      "production",
      user.scope?.endsWith("/production"),
    );
    $("#identity").replaceChildren(
      person({ label: user.label }),
      el(
        "small",
        !user.role && user.grants.length
          ? t("Uygulama seçin", "Select application")
          : role(user.role),
      ),
    );
    $("#logout").hidden = $("aside").hidden = false;
    $("#foot").textContent =
      subtitle ??
      (user.readonly
        ? t("Salt okunur", "Read only")
        : t("Özel erişim", "Private access"));
    $("nav").replaceChildren(
      ...screens.map((name) => {
        const b = button(title(name), () => navigate(name, true));
        b.dataset.name = name;
        if (
          screens.length > 4 &&
          ["members", "report", "account"].includes(name)
        )
          b.dataset.section = name;
        b.prepend(icon(name));
        return b;
      }),
    );

    $("nav").setAttribute("aria-label", t("Ana menü", "Main navigation"));
  }
  return { render, title, person, role };
}
