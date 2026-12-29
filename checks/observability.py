"""Check local lab isolation, dashboard references and alarm ownership offline."""
from pathlib import Path
import json
import re
import yaml

root = Path(__file__).resolve().parents[1]
lab = root / "observability"


def load(path):
    return yaml.safe_load((lab / path).read_text())


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


compose = load("compose.yaml")
require(compose["networks"]["default"]["internal"] is True, "Private lab network required")
for role, item in compose["services"].items():
    require(re.search(r"@sha256:[0-9a-f]{64}$", item["image"]), f"Pin {role} image")
    ports = item.get("ports", [])
    require(ports == (["127.0.0.1::3000"] if role == "grafana" else []), f"Unexpected binding {role}")
    if role != "grafana":
        require("networks" not in item and "network_mode" not in item, f"Isolate {role}")
    if role in {"api", "worker"}:
        require(item["environment"]["HC_OBSERVABILITY"] == "demo-network", "Expected synthetic mode")
require(not compose["services"]["worker"].get("secrets"), "No application token on worker")
receiver, = load("alertmanager.yml")["receivers"]
require(set(receiver) == {"name", "webhook_configs"}, "Only local drill receiver allowed")
require(receiver["webhook_configs"] == [{
    "url": "http://receiver:8099/events", "send_resolved": True,
    "http_config": {"authorization": {"credentials_file": "/run/secrets/webhook-token"}},
}],
        "Expected local firing and resolution")
panels = json.loads((lab / "grafana/dashboards/operations.json").read_text())["panels"]
sources = {s["uid"] for s in load("grafana/provisioning/datasources/sources.yaml")["datasources"]}
require(sources == {"hc-prom", "hc-loki", "hc-tempo"}, "Missing data source")
rules = [r for group in load("prometheus/rules.yml")["groups"] for r in group["rules"]]
alerts = {r["alert"] for r in rules if "alert" in r}
records = {r["record"] for r in rules if "record" in r}
require(len(alerts) == 26 and len(records) == 22 and len(rules) == 48, "Unexpected rule inventory")
require(len(panels) == len({p["id"] for p in panels}) == 34, "Unexpected dashboard inventory")
fixtures = load("prometheus/rules.test.yml")["tests"]
readiness = next(p for p in panels if p["id"] == 1)["targets"][0]["expr"]
tested_ready = next(case for case in fixtures if case["name"] == "discovered role readiness")
require(all(c["expr"] == readiness for c in tested_ready["promql_expr_test"]),
        "Exercise the deployed readiness query for missing and combined roles")
tested = {example["alertname"] for case in fixtures
          for example in case.get("alert_rule_test", []) if example["exp_alerts"]}
host_alerts = {r["alert"] for group in load("prometheus/host.rules.yml")["groups"] for r in group["rules"]}
require(host_alerts == {"HodeConnectHostHold", "HodeConnectHostEvidenceMissing"}, "Unexpected host signals")
host_rules = {r["alert"]: r["expr"] for group in load("prometheus/host.rules.yml")["groups"] for r in group["rules"]}
hold = host_rules["HodeConnectHostHold"]
require("hc_host_sample_timestamp_seconds unless" in hold, "Missing partial host sample check")
require(all(hold.count("hc_host_"+s) == 2 for s in ("release_held","release_pending_seconds","renewal_hold_seconds","unarchived_wal_seconds","disk_free_ratio","expected_handshake_age_seconds","certificate_remaining_seconds","login_throttled")), "Incomplete host hold signals")
relay_alerts = {r["alert"] for group in load("prometheus/notifications.rules.yml")["groups"] for r in group["rules"]}
require(relay_alerts == {"HodeConnectNotificationWorker"}, "Unexpected relay signals")
require(tested == alerts | host_alerts | relay_alerts, "Every alert needs a positive fixture")
doc = (root / "docs/runbooks/observability.md").read_text()
metrics = (root / "src/observability/metrics.ts").read_text()
names = {"hodeconnect_" + name for name in re.findall(r'this\.(?:gauge|counter|histogram)\(\s*"(\w+)"', metrics)}
names.add("hodeconnect_export_failures_total")
expressions = []
for r in rules:
    expressions.append(r["expr"])
    if "alert" in r:
        require(re.fullmatch(r"HodeConnect[A-Za-z]{1,64}", r["alert"]), "Receiver rejects alert name")
        require(r["labels"]["owner"] and r["labels"]["severity"] in {"critical", "warning"}, r["alert"])
        require(r["alert"].removeprefix("HodeConnect") in doc, f"Update runbook for {r['alert']}")
for p in panels:
    require(p["datasource"]["uid"] in sources, p["title"])
    expressions.extend(t["expr"] for t in p["targets"])
commercial_panel = next(p for p in panels if p["id"] == 34)
tested_commercial = next(f for f in fixtures if f["name"].startswith("commercial lifecycle"))
require([t["expr"] for t in commercial_panel["targets"]] ==
        [c["expr"] for c in tested_commercial["promql_expr_test"]], "Exercise commercial panel queries")
hold_rule = next(r for r in rules if r.get("alert") == "HodeConnectCommercialHold")
require(hold_rule["for"] == "1m" and all(s in hold_rule["expr"] for s in (
    "commercial_expected == 1", "commercial_ready == 0", "paused == 0", "hodeconnect:snapshot:fresh")), "Commercial readiness gate")
accounting = [r["expr"] for r in rules if r.get("record", "").startswith(("hodeconnect:eligible:", "hodeconnect:burn:")) or r.get("alert") == "HodeConnectServerErrors"]
require(len(accounting) == 5 and all('reason!~"paused|commercial"' in expr for expr in accounting), "Separate held submissions from generic failure accounting")
for metric in ("commercial_ready","commercial_expected","paused","template_failure_recent","delivery_failure_recent","asset_quarantine_count","asset_quarantine_oldest_seconds"):
    require(any("hodeconnect_"+metric in t["expr"] and "hodeconnect:snapshot:fresh" in t["expr"] for p in panels for t in p["targets"]),metric)
require(not compose["services"]["receiver"].get("depends_on"), "Watcher must start independently")
for name in ("hodeconnect:burn:ratio5m", "hodeconnect:burn:ratio1h", "hodeconnect:ledger_usd_micros:max", "hodeconnect:class_oldest_seconds:max"):
    require(name in records and any(name in t["expr"] for p in panels for t in p["targets"]), f"Missing panel for {name}")
# Only raw counter ranges may feed reset correction. Check every occurrence,
# including mixed expressions where another term already uses rate().
matcher = r'[a-zA-Z_]\w*\s*(?:=~|!~|!=|=)\s*"(?:[^"\\]|\\.)*"'
counter_range = re.compile(
    r"\b(?:increase|rate)\s*\(\s*[a-zA-Z_:][\w:]*_(?:total|count|sum|bucket)\s*"
    rf"(?:\{{\s*(?:{matcher}(?:\s*,\s*{matcher})*\s*,?)?\s*\}}\s*)?"
    r"\[\s*\d+(?:ms|[smhdwy])\s*\]\s*\)"
)


histograms = {"hodeconnect_" + name for name in re.findall(r'this\.histogram\(\s*"(\w+)"', metrics)}
histogram_series = {f"{base}_{suffix}" for base in histograms for suffix in ("count", "sum", "bucket")}
names.update(histogram_series)


def resets_before_aggregation(expr):
    remaining = set(re.findall(r"\b[\w:]+\b", counter_range.sub("", expr)))
    return not remaining.intersection(histogram_series) and not any(name.endswith("_total") for name in remaining)


for sample in ("hodeconnect_http_request_duration_seconds_count","hodeconnect_http_request_duration_seconds_bucket","hodeconnect_http_request_duration_seconds_sum","hodeconnect_provider_attempts_total", 'hodeconnect_http_requests_total{status=~"5.."}'):
    valid = f"sum by (outcome) (increase({sample}[5m]))"
    invalid = f"increase((sum by (outcome) ({sample}))[5m:])"
    require(resets_before_aggregation(valid), "Allow per-series increases")
    require(not resets_before_aggregation(invalid), "Reject resets after aggregation")
    require(not resets_before_aggregation(f"{valid} + {invalid}"), "Check every counter")
for rule in rules:
    require(resets_before_aggregation(rule["expr"]),
            f"Handle counter resets before aggregation in {rule.get('record') or rule.get('alert')}")
for panel in panels:
    for target in panel["targets"]:
        require(resets_before_aggregation(target["expr"]),
                f"Handle counter resets before aggregation in {panel['title']}")
for name in re.findall(r'\bhode[a-zA-Z]+[_:][\w:]+', "\n".join(expressions)):
    require(name.removesuffix("_bucket") in names | records, f"Unknown signal {name}")
print(f"{len(alerts)} alerts, {len(records)} recording rules, {len(panels)} panels and lab boundaries checked")
