import {
  prepare,
  plan,
  evaluate,
  accepts,
  formats,
  intentCache,
  editorJSON,
} from "./steps.js";

export function setupForms(el, json, reset) {
  const variables = new Map();
  const drafts = new Map();
  const cache = intentCache();
  let active, targets, presets;
  const showVars = () => {
    el("variables").textContent = variables.size
      ? json(Object.fromEntries(variables))
      : "Henüz değişken yok.";
  };
  function status() {
    const enabled = !!(
      el("before").value.trim() || el("afterScript").value.trim()
    );
    el("scriptsTab").classList.toggle("enabled", enabled);
    el("scriptsTab").title = enabled
      ? "Betikler etkin"
      : "İsteğe bağlı JSON betikleri";
  }
  function changed() {
    drafts.set(active, {
      before: el("before").value,
      post: el("afterScript").value,
      accept: el("accept").value,
      media: el("media").value,
    });
    status();
    reset();
  }
  for (const [id, options] of [
    ["media", formats],
    ["accept", accepts],
  ])
    for (const item of options) el(id).add(new Option(item, item));
  for (const id of ["before", "afterScript", "accept", "media"])
    el(id).oninput = changed;
  el("clearSteps").onclick = () => {
    el("before").value = el("afterScript").value = "";
    changed();
  };
  el("clearVars").onclick = () => {
    variables.clear();
    cache.clearVariables();
    showVars();
  };
  function load(id, phase) {
    el(id).value = editorJSON(presets[phase]);
    changed();
    el(id).focus();
  }
  el("beforeExample").onclick = () => load("before", "before");
  el("afterExample").onclick = () => load("afterScript", "after");
  showVars();

  function select(op) {
    active = op.id;
    presets = op["x-hodeconnect-console"];
    const draft = drafts.get(active);
    el("accept").value = draft?.accept ?? accepts[0];
    el("before").value = draft?.before ?? "";
    el("afterScript").value = draft?.post ?? "";
    targets = { "headers.Accept": "accept" };
    if (op.requestBody) {
      targets["headers.Content-Type"] = "media";
      el("media").value = draft?.media ?? formats[0];
    }
    for (const param of op.parameters) {
      if (param.in === "query" && op.id === "events")
        targets["params." + param.name] = param.name;
    }
    if (op.path.includes("{id}")) targets["params.messageId"] = "messageId";
    el("beforeNote").textContent =
      "Alanlar · " +
      (op.requestBody ? "body.* · " : "") +
      Object.keys(targets).join(" · ") +
      (presets.beforeHint ? ". " + presets.beforeHint : "");
    el("scripts").scrollTop = 0;
    el("beforeExample").title =
      presets.beforeHint ?? "Seçili işlem için örnek yükle";
    status();
  }
  function apply(submitting, pin) {
    const program = plan(el("afterScript").value, variables);
    const keys = (text) => {
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Geçerli bir JSON gövdesi girin.");
      }
      if (
        !Array.isArray(data?.items) ||
        data.items.length < 1 ||
        data.items.length > 8 ||
        data.items.some(
          (x) =>
            typeof x?.key !== "string" || !/^[a-zA-Z0-9_-]{16,96}$/.test(x.key),
        )
      )
        throw new Error("1–8 öğe ekleyin. Her anahtar 16–96 karakter olmalı.");
      return "batch:" + JSON.stringify(data.items.map((item) => item.key));
    };
    const key =
      active === "batch"
        ? keys(el("json").value)
        : submitting
          ? el("intent").value
          : null;
    const { snapshot, commit } = cache.prepare(
      key,
      el("before").value,
      variables,
    );
    const fields = Object.fromEntries(
      Object.entries(targets).map(([name, id]) => [name, el(id).value]),
    );
    const { body, fields: edited } = prepare(
      el("before").value,
      fields,
      targets["headers.Content-Type"] ? el("json").value : undefined,
      snapshot.vars,
      snapshot,
      pin,
    );

    if (active === "batch" && keys(body) !== key)
      throw new Error(
        "Betik öğe anahtarlarını değiştiremez. Yeni iş için yeni örnek oluşturun.",
      );
    const changedTarget = Object.keys(targets).some(
      (name) =>
        name === "params.messageId" &&
        edited[name] !== fields[name] &&
        (active === "cancel" || !!fields[name]),
    );
    if (targets["headers.Content-Type"] && el("json").value !== body)
      el("json").value = body;
    for (const [name, id] of Object.entries(targets))
      el(id).value = edited[name];
    return {
      program,
      changedTarget,
      commit,
      undo() {
        for (const [name, id] of Object.entries(targets))
          el(id).value = fields[name];
      },
    };
  }
  function check(program, response) {
    const results = evaluate(program, response, variables);
    showVars();
    return results;
  }
  return { select, apply, check, canRefresh: cache.canRefresh };
}
