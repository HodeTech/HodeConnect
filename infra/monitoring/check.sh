#!/bin/bash
# Validate production syntax and every dashboard expression without any credentials.
set -euo pipefail
cd "$(dirname "$0")/../.."
DOCKER_HOST=$(node --input-type=module -e 'import {localDocker} from "./scripts/trusted-tool.mjs"; process.stdout.write(localDocker().env.DOCKER_HOST)')
docker_bin=$(node --input-type=module -e 'import {trustedTool} from "./scripts/trusted-tool.mjs"; process.stdout.write(trustedTool("docker"))')
unset DOCKER_CONTEXT BUILDX_BUILDER BUILDKIT_HOST
run_local_docker() { (exec -a docker "$docker_bin" "$@"); }
export DOCKER_HOST
cd infra/monitoring
# Verify the provisioned data source stays available within the tested task budget.
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const unit = readFileSync("hc-grafana.service", "utf8");
const disabled = new Set(unit.match(/^Environment=GF_PLUGINS_DISABLE_PLUGINS=(.+)$/m)?.[1].split(","));
assert.match(unit, /^TasksMax=64$/m);
assert.match(unit, /^Environment=GOMAXPROCS=2$/m);
for (const name of ["cloudwatch", "grafana-azure-monitor-datasource", "stackdriver"]) {
  assert(disabled.has(name), "Unexpected bundled backend " + name);
}
const sources = readFileSync("provisioning/datasources/pair.yaml", "utf8");
const types = [...sources.matchAll(/^\s+type: (\S+)$/gm)].map(m => m[1]);
assert.deepEqual(types, ["prometheus"]);
for (const type of types) assert(!disabled.has(type), "Disabled dashboard data source " + type);
JS
prom=prom/prometheus@sha256:565ee86501224ebbb98fc10b332fa54440b100469924003359edf49cbce374bd
alerts=prom/alertmanager@sha256:690c7b525f4367aa91f73e2f91c632206d32e97c6384bdbf2fb7a861b420340d
tool(){
  run_local_docker run --rm --network none -v "$PWD:/monitor:ro" -w /monitor --entrypoint /bin/promtool "$prom" "$@"
}
tool check config --syntax-only prometheus.yml
tool test rules rules.test.yml
run_local_docker run --rm --network none -v "$PWD:/monitor:ro" --entrypoint /bin/amtool "$alerts" check-config /monitor/alertmanager.yml
node --input-type=module <<'JS' | run_local_docker run -i --rm --network none --entrypoint /bin/promtool "$prom" check rules /dev/stdin
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const boards=["dashboard.json","detail.json"].map(p=>JSON.parse(readFileSync(p,"utf8")));
assert.deepEqual(boards.map(b=>b.uid),["hc-dedicated","hc-pair-detail"]);
const install=readFileSync("../host/prepare.sh","utf8");
assert.match(install, /^ +bash infra\/host\/dashboards\.sh$/m);
const rules=[];
for(const [i,b] of boards.entries()){
  assert.equal(b.refresh, i?"30s":"10s");
  assert(b.panels.reduce((n,p)=>n+(p.targets?.length??0),0) <= (i?21:11), "Dashboard query budget");
  assert(b.links.some(l=>l.keepTime && l.url.startsWith("/d/"+boards[1-i].uid+"/")));
  const ids=new Set(), cells=new Set();
  for(const p of b.panels){
    assert(!ids.has(p.id)); ids.add(p.id);
    const {x,y,w,h}=p.gridPos;
    assert(x>=0 && y>=0 && w>0 && h>0 && x+w<=24);
    for(let a=x;a<x+w;a++)for(let j=y;j<y+h;j++){
      const cell=a+","+j;
      assert(!cells.has(cell),b.uid+" overlap "+cell);cells.add(cell);
    }
    if(p.type==="row"){assert(!p.collapsed && !p.panels.length);continue;}
    assert(p.description && p.datasource.uid==="hc-pair" && p.targets.length);
    for(const t of p.targets){
      assert(t.expr && t.instant===(p.type==="stat") && t.range!==t.instant);
      rules.push({record:"hc_dashboard_"+rules.length,expr:t.expr});
    }
  }
}
if(!rules.length)throw Error("Missing production dashboard");
console.log(JSON.stringify({groups:[{name:"dashboard",rules}]}));
JS
# Evaluate the actual stat panel queries. An empty installation, a missing target
# and a silent rule pipeline must produce distinguishable results.
node --input-type=module <<'JS' | run_local_docker run -i --rm --network none --entrypoint /bin/promtool "$prom" test rules /dev/stdin
import { readFileSync } from "node:fs";
const {panels} = JSON.parse(readFileSync("dashboard.json","utf8"));
const roles=["api","worker","intake"];
const detail=JSON.parse(readFileSync("detail.json","utf8")).panels;
const check=(id,eval_time,exp_samples,index=0)=>({expr:[...panels,...detail].find(p=>p.id===id).targets[index].expr,eval_time,exp_samples});
const sample=(labels,value)=>({labels,value});
console.log(JSON.stringify({evaluation_interval:"10s",tests:[{
  name:"dashboard ready, drift and stale",
  interval:"10s",
  input_series:[
    {series:'hc_last_success_seconds{task="alarm"}',values:"0 7 7 7 7 7"},
    {series:"hc_inventory_timestamp_seconds",values:"0 10 20 20 20 20"},
    {series:"hc_inventory_committed",values:"1+0x5"},
    {series:"hc_inventory_scopes",values:"0 1 1 1 1 1"},
    {series:'ALERTS{alertname="PairWatchdog",alertstate="firing"}',values:"1 stale"},
    ...roles.flatMap(role=>[
      {series:'hc_supervisor_timestamp_seconds{role="'+role+'"}',values:role==="worker"?"0 10 20 stale 40 50":"0+10x5"},
      {series:'hc_scope_expected{role="'+role+'",slot="1"}',values:"_ 1 1 1 1 1"},
      {series:'hc_scope_running{role="'+role+'",slot="1"}',values:role==="worker"?"_ _ 1 1 1 1":"_ 1 1 1 1 1"}
    ])
  ],
  promql_expr_test:[
    check(1,"0s",["a","b"].map(side=>sample('{side="'+side+'"}',-1))),
    check(4,"0s",roles.map(role=>sample('{role="'+role+'"}',0))),
    check(4,"10s",roles.map(role=>sample('{role="'+role+'"}',Number(role==="worker")))),
    check(4,"30s",roles.map(role=>sample('{role="'+role+'"}',role==="worker"?-1:0))),
    check(4,"50s",roles.map(role=>sample('{role="'+role+'"}',-1))),
    check(22,"50s",[]),
    check(7,"0s",[]),
    check(7,"20s",[sample('{task="alarm"}',13)]),
    check(8,"0s",[sample('{}',0)]),
    check(8,"10s",[]),
    check(9,"10s",[sample('{}',0)]),
    check(10,"0s",[sample('{}',1)]),
    check(10,"50s",[sample('{}',0)]),
    check(20,"0s",[sample('{}',0)]),
    check(20,"10s",[sample('{}',1)]),
    check(20,"10s",[],1),
    check(20,"30s",[]),
    check(20,"50s",[]),
    check(24,"20s",[sample('{task="alarm"}',13)]),
    check(28,"0s",[sample('{alertname="Etkin uyarı"}',0)]),
    check(28,"10s",[])
  ]
},{
  name:"missing targets, split alerts and absent inventory",
  interval:"10s",
  input_series:[
    {series:'up{job="hc-pair",side="a"}',values:"1 0"},
    {series:'ALERTS{alertname="PairDiskCritical",alertstate="firing",severity="critical"}',values:"1 1"},
    {series:'ALERTS{alertname="PairResourcePressure",alertstate="pending",severity="warning"}',values:"1 1"}
  ],
  promql_expr_test:[
    check(1,"10s",[sample('up{job="hc-pair",side="a"}',0),sample('{side="b"}',-1)]),
    check(2,"10s",[]),
    check(8,"10s",[sample('{}',1)]),
    check(8,"10s",[],1),
    check(10,"10s",[sample('{}',-1)]),
    check(11,"10s",[sample('{job="hc-pair",side="a"}',0.5)]),
    check(13,"10s",[sample('{job="hc-pair",side="a"}',2)]),
    check(27,"10s",[sample('{alertname="PairResourcePressure"}',1)])
  ]
},{
  name:"provider evidence requires a current nonempty inventory",
  interval:"10s",
  input_series:[
    {series:'hc_last_success_seconds{task="provider"}',values:"0 7 7 7 7"},
    {series:"hc_inventory_timestamp_seconds",values:"0 10 20 30 50"},
    {series:"hc_inventory_committed",values:"1 1 1 0 1"},
    {series:"hc_inventory_scopes",values:"0 0 1 1 1"}
  ],
  promql_expr_test:[
    ...[7,26].flatMap(id=>[
      check(id,"10s",[]),
      check(id,"20s",[sample('{task="provider"}',13)]),
      check(id,"30s",[]),
      check(id,"40s",[])
    ])
  ]
}]}));
JS
