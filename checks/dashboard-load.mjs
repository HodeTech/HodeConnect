// Offline operator benchmark. Never contact a provisioned data source.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { localDocker, trustedTool } from "../scripts/trusted-tool.mjs";

const boards = {
  baseline: execFileSync(
    "/usr/bin/git",
    [
      "cat-file",
      "blob",
      "02f556e02a48b2cc42eb3c498cf7e814efb8273d:infra/monitoring/dashboard.json",
    ],
    {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", GIT_NO_LAZY_FETCH: "1" },
    },
  ),
  overview: readFileSync("infra/monitoring/dashboard.json", "utf8"),
  detail: readFileSync("infra/monitoring/detail.json", "utf8"),
};
const urls = [];
const counts = {};
for (const [name, raw] of Object.entries(boards)) {
  const targets = JSON.parse(raw).panels.flatMap((p) => p.targets ?? []);
  counts[name] = targets.length;
  for (const { expr, instant } of targets) {
    const route = instant
      ? "query?time=1710043200"
      : "query_range?start=1710000000&end=1710043200&step=60";
    urls.push(
      name + " " + route + "&stats=all&query=" + encodeURIComponent(expr),
    );
  }
}
// Each of two clients executes a warmup followed by five measured refreshes.
// Use a fixed time range and series, including an empty application inventory.
const script = String.raw`
set -eu
cd /tmp
echo 'global: {scrape_interval: 10s}' > config.yml
awk 'BEGIN{
 for(t=1709999700;t<=1710043200;t+=10){
  for(i=1;i<=2;i++){
   s=i==1?"a":"b";
   printf "up{job=\"hc-pair\",side=\"%s\"} 1 %d\n",s,t
   printf "hc_host_disk_ratio{side=\"%s\"} 0.24 %d\n",s,t
   printf "hc_host_free_ratio{side=\"%s\"} 0.60 %d\n",s,t
  }
  print "hc_inventory_timestamp_seconds",t,t
  print "hc_inventory_committed 1",t
  print "hc_inventory_scopes 0",t
 }
 print "# EOF"
}' > data.om
promtool tsdb create-blocks-from openmetrics data.om store >/dev/null
prometheus --config.file=config.yml --web.listen-address=127.0.0.1:9090 --storage.tsdb.path=store >log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for i in $(seq 1 60); do
 if wget -qO- http://127.0.0.1:9090/-/ready >/dev/null 2>&1; then break; fi
 sleep 0.2
done
wget -qO check.json 'http://127.0.0.1:9090/api/v1/query?time=1710043200&query=count_over_time%28hc_inventory_scopes%5B12h%5D%29'
grep -q '"4320"' check.json
cat >urls
reader(){
 for round in 0 1 2 3 4 5;do
  while read -r name query; do
   wget -qO "$1.json" "http://127.0.0.1:9090/api/v1/$query"
   if [ "$round" != 0 ];then
    echo "$name $(sed -n 's/.*"execTotalTime":\([^,}]*\).*/\1/p' "$1.json")"
   fi
  done <urls
 done
}
reader one >one & first=$!
reader two >two & second=$!
wait "$first"
wait "$second"
cat one two
`;
const image =
  "prom/prometheus@sha256:565ee86501224ebbb98fc10b332fa54440b100469924003359edf49cbce374bd";
const output = execFileSync(
  trustedTool("docker"),
  [
    "run",
    "--rm",
    "--init",
    "--pull=never",
    "-i",
    "--network=none",
    "--cpus=2",
    "--entrypoint=/bin/sh",
    image,
    "-ec",
    script,
  ],
  {
    argv0: "docker",
    env: localDocker().env,
    input: urls.join("\n") + "\n",
    timeout: 90000,
    encoding: "utf8",
  },
);
for (const [name, count] of Object.entries(counts)) {
  const times = output
    .trim()
    .split("\n")
    .filter((l) => l.startsWith(name + " "))
    .map((l) => Number.parseFloat(l.split(" ")[1]) * 1000)
    .sort((a, b) => a - b);
  assert(
    times.length === count * 10 &&
      times.every((t) => Number.isFinite(t) && t >= 0),
  );
  console.log(
    name,
    times.length,
    "requests, p95",
    times[Math.ceil(times.length * 0.95) - 1].toFixed(3),
    "ms",
  );
}
