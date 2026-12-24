export function openGuide({ op, common, example, node }) {
  const guide = op["x-hodeconnect-console"];
  const dialog = document.getElementById("guide");
  const content = document.getElementById("guideBody");
  const success = op.responses[202] ? 202 : 200;
  const response = op.responses[success].content["application/json"].example;
  document.getElementById("guideTitle").textContent = op.summary;
  content.replaceChildren(
    node("code", op.method + " " + op.path),
    node("p", op.description),
    node("strong", "Yetki · " + guide.permission),
    node("p", common.authorization),
  );
  function section(name, rows) {
    const list = node("dl", "");
    for (const [key, value] of rows)
      list.append(node("dt", key), node("dd", value));
    content.append(node("h3", name), list);
  }
  function sample(name, value) {
    const detail = node("details", "");
    detail.append(
      node("summary", name),
      node("pre", JSON.stringify(value, null, 2)),
    );
    content.append(detail);
  }
  section("İstek", Object.entries(guide.fields));
  if (guide.usage)
    section(
      op.requestBody ? "Şablonlar" : "Kullanım",
      Object.entries(guide.usage),
    );
  if (op.requestBody) sample("Seçili şablonun örnek gövdesi", example);
  content.append(
    node("h3", "Yanıt · HTTP " + success),
    node("p", op.responses[success].description),
  );
  if (response !== undefined) sample("OpenAPI yanıt örneği", response);
  section(
    "Hatalar ve çözüm",
    Object.keys(op.responses)
      .filter((status) => status >= 400)
      .map((status) => [status, op.responses[status].description]),
  );
  content.append(node("p", common.trace));
  dialog.showModal();
  content.scrollTop = 0;
}
