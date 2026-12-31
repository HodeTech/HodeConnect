import { requireState, roles, units } from "./inventory.mjs";
// Enumerate all expected instances from the pinned inventory. No addresses, names,
// version IDs or free-form strings in labels. No arbitrary label expansion.
export function metrics(current, data, beats, now) {
  const lines = [
    "hc_inventory_timestamp_seconds " + now / 1000,
    "hc_inventory_scopes " + current.entries.length,
    "hc_inventory_committed " + Number(data.phase === "committed"),
  ];
  for (const role of roles) {
    const expected = units(current.entries, role);
    const b = beats[role],
      s = data[role];
    requireState(b.digest === current.digest && s.expected === expected.length);
    lines.push(
      'hc_supervisor_timestamp_seconds{role="' +
        role +
        '"} ' +
        Date.parse(s.observed) / 1000,
    );
    const running = new Set(b.instances.map((x) => x.unit));
    for (const [i, unit] of expected.entries()) {
      const id = current.entries[i].id;
      lines.push(
        'hc_scope_expected{role="' + role + '",slot="' + id + '"} 1',
        'hc_scope_running{role="' +
          role +
          '",slot="' +
          id +
          '"} ' +
          Number(running.has(unit)),
      );
    }
  }
  for (const key of ["alarm", "backup", "provider"]) {
    lines.push(
      'hc_last_success_seconds{task="' +
        key +
        '"} ' +
        (data[key] ? Date.parse(data[key]) / 1000 : 0),
    );
  }
  return lines.join("\n") + "\n";
}
