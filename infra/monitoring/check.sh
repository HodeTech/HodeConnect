#!/bin/bash
# Validate production syntax and every dashboard expression without any credentials.
set -euo pipefail
cd "$(dirname "$0")"
prom=prom/prometheus@sha256:565ee86501224ebbb98fc10b332fa54440b100469924003359edf49cbce374bd
alerts=prom/alertmanager@sha256:690c7b525f4367aa91f73e2f91c632206d32e97c6384bdbf2fb7a861b420340d
tool(){
  docker run --rm --network none -v "$PWD:/monitor:ro" -w /monitor --entrypoint /bin/promtool "$prom" "$@"
}
tool check config --syntax-only prometheus.yml
tool test rules rules.test.yml
docker run --rm --network none -v "$PWD:/monitor:ro" --entrypoint /bin/amtool "$alerts" check-config /monitor/alertmanager.yml
node --input-type=module <<'JS' | docker run -i --rm --network none --entrypoint /bin/promtool "$prom" check rules /dev/stdin
import {readFileSync} from 'node:fs';
const {panels}=JSON.parse(readFileSync("dashboard.json","utf8"));
const rules=panels.flatMap(p=>p.targets).map(({expr},i)=>({record:"hc_dashboard_"+i,expr}));
if(!rules.length)throw Error("Missing production dashboard");
console.log(JSON.stringify({groups:[{name:"dashboard",rules}]}));
JS
