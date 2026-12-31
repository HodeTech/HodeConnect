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
# Evaluate the actual stat panel queries. An empty installation, a missing target
# and a silent rule pipeline must produce distinguishable results.
node --input-type=module <<'JS' | docker run -i --rm --network none --entrypoint /bin/promtool "$prom" test rules /dev/stdin
import { readFileSync } from "node:fs";
const {panels} = JSON.parse(readFileSync("dashboard.json","utf8"));
const roles=["api","worker","intake"];
const check=(id,eval_time,exp_samples)=>({expr:panels.find(p=>p.id===id).targets[0].expr,eval_time,exp_samples});
const sample=(labels,value)=>({labels,value});
console.log(JSON.stringify({evaluation_interval:"10s",tests:[{
  name:"dashboard ready, drift and stale",
  interval:"10s",
  input_series:[
    {series:"hc_inventory_timestamp_seconds",values:"0 10 20 20 20 20"},
    {series:"hc_inventory_committed",values:"1+0x5"},
    {series:"hc_inventory_scopes",values:"0 1 1 1 1 1"},
    {series:'ALERTS{alertname="PairWatchdog",alertstate="firing"}',values:"1 stale"},
    ...roles.flatMap(role=>[
      {series:'hc_supervisor_timestamp_seconds{role="'+role+'"}',values:"0+10x5"},
      {series:'hc_scope_expected{role="'+role+'",slot="1"}',values:"_ 1 1 1 1 1"},
      {series:'hc_scope_running{role="'+role+'",slot="1"}',values:role==="worker"?"_ _ 1 1 1 1":"_ 1 1 1 1 1"}
    ])
  ],
  promql_expr_test:[
    check(1,"0s",["a","b"].map(side=>sample('{side="'+side+'"}',-1))),
    check(4,"0s",roles.map(role=>sample('{role="'+role+'"}',0))),
    check(4,"10s",roles.map(role=>sample('{role="'+role+'"}',Number(role==="worker")))),
    check(4,"50s",[]),
    check(8,"0s",[sample('{alertname="Etkin uyarı"}',0)]),
    check(8,"10s",[])
  ]
}]}));
JS
