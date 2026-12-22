import { prepare, plan, evaluate, accepts, formats } from "./steps.js";

export function setupForms(el, json, reset) {
  const variables = new Map();
  const drafts = new Map();
  let active, targets, context, presets;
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
    if (context) context.script = null;
    context?.vars.clear();
    showVars();
  };
  function load(id, phase) {
    el(id).value = json(presets[phase]);
    changed();
    el(id).focus();
  }
  el("beforeExample").onclick = () => load("before", "before");
  el("afterExample").onclick = () => load("afterScript", "after");
  showVars();

  function select(op) {
    active = op.id;
    presets = op["x-hodemail-console"];
    const draft = drafts.get(active);
    el("accept").value = draft?.accept ?? accepts[0];
    el("before").value = draft?.before ?? "";
    el("afterScript").value = draft?.post ?? "";
    targets = { "headers.Accept": "accept" };
    if (op.requestBody) targets["headers.Content-Type"] = "media";
    for (const param of op.parameters) {
      if (param.in === "query") targets["params." + param.name] = param.name;
    }
    if (op.path.includes("{messageId}"))
      targets["params.messageId"] = "messageId";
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
  function apply(submitting) {
    const program = plan(el("afterScript").value, variables);
    const key = submitting ? el("intent").value : null;
    // Keep generated values and inputs stable for a retry of this intent.
    // A failed variable lookup must not pin an incomplete snapshot.
    const script = el("before").value;
    const sameKey = submitting && context?.key === key;
    const candidate = {
      key,
      script,
      now: sameKey ? context.now : Date.now(),
      uuid: sameKey ? context.uuid : crypto.randomUUID(),
      vars:
        sameKey && context.script === script
          ? context.vars
          : new Map(variables),
    };
    const fields = Object.fromEntries(
      Object.entries(targets).map(([name, id]) => [name, el(id).value]),
    );
    const { body, fields: edited } = prepare(
      el("before").value,
      fields,
      submitting ? el("json").value : undefined,
      candidate.vars,
      candidate,
    );
    if (submitting) context = candidate;
    const changedTarget = Object.keys(targets).some(
      (name) => name.startsWith("params.") && edited[name] !== fields[name],
    );
    if (submitting && el("json").value !== body) el("json").value = body;
    for (const [name, id] of Object.entries(targets))
      el(id).value = edited[name];
    return { program, changedTarget };
  }
  function check(program, response) {
    const results = evaluate(program, response, variables);
    showVars();
    return results;
  }
  return { select, apply, check };
}
