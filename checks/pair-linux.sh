#!/bin/bash
# Syntax + data round-trip only. The disposable network namespace has no NIC.
set -euo pipefail
cd "$(dirname "$0")/.."
# This check can also be run on its own. Validate the endpoint before creating
# the temporary private key or mounting any files.
DOCKER_HOST=$(node --input-type=module -e 'import {localDocker} from "./scripts/trusted-tool.mjs"; process.stdout.write(localDocker().env.DOCKER_HOST)')
docker_bin=$(node --input-type=module -e 'import {trustedTool} from "./scripts/trusted-tool.mjs"; process.stdout.write(trustedTool("docker"))')
run_local_docker() { (exec -a docker "$docker_bin" "$@"); }
export DOCKER_HOST
unset DOCKER_CONTEXT BUILDX_BUILDER BUILDKIT_HOST
umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cp checks/firewall-test.sh "$work/"
HC_PAIR_PARSE="$work" node --test scripts/platform/pair.test.mjs
openssl req -newkey rsa:2048 -nodes -x509 -days 1 -subj /CN=kimlik.hodeconnect.internal -keyout "$work/key" -out "$work/ca.pem" 2>/dev/null
# Only this isolated host test needs root for nftables, systemd paths and loopback sshd.
run_local_docker run --rm --user 0:0 --network none --cap-add NET_ADMIN -v "$work:/test:ro" -v "$PWD/infra/host:/src:ro" -v "$PWD/infra/monitoring:/mon:ro" hc-pair-test:local bash -eu -c '
for n in /test/*.nft; do nft --check -f "$n"; done
mkdir -p /opt/hc-control/infra /etc/hc/edge /opt/hc-tools
ln -s /src /opt/hc-control/infra/host
ln -s /mon /opt/hc-control/infra/monitoring
for exe in /usr/bin/node /opt/hc-tools/bao /opt/hc-tools/prometheus /opt/hc-tools/alertmanager; do
  if ! test -e "$exe"; then ln -s /usr/bin/true "$exe"; fi
done
printf "[Service]\nExecStart=/usr/bin/true\n" >/etc/systemd/system/postgresql.service
systemd-analyze verify /src/*.service /src/*.timer /mon/*.service
cp /src/hc-alarm.service /src/hc-alarm.socket /src/hc-firewall.service /etc/systemd/system/
install -D -m 0644 /src/hc-alarm.service.d/dispatch.conf /etc/systemd/system/hc-alarm.service.d/dispatch.conf
systemd-analyze verify hc-alarm.socket hc-alarm.service
cp /test/ca.pem /etc/hc/edge/
cat /test/key /test/ca.pem >/etc/hc/edge/identity.pem
haproxy -c -f /src/identity.cfg
haproxy -c -f /test/pair-haproxy.cfg
mkdir -p /etc/systemd/system/hc-backup@vault.service.d
install -D -m 0644 /src/hc-backup@vault.timer.d/schedule.conf /etc/systemd/system/hc-backup@vault.timer.d/schedule.conf
cp /src/hc-backup@vault.service.d/identity.conf /etc/systemd/system/hc-backup@vault.service.d/
cp /src/hc-backup@.* /src/hc-bao.service /etc/systemd/system/
systemd-analyze verify hc-backup@base.timer hc-backup@vault.timer hc-backup@vault.service
mkdir -p /run/sshd
ssh-keygen -q -t ed25519 -N "" -f /tmp/check-host
/usr/sbin/sshd -t -f /src/admin-sshd.conf -h /tmp/check-host
rm /tmp/check-host*
# Exercise the real two-file installer on a private container filesystem.
(
  install -d -m 0750 /etc/hc/grafana
  cd /tmp
  mkdir -p infra/monitoring
  cp /mon/detail.json infra/monitoring/
  target=/etc/hc/grafana/dashboards
  if bash /src/dashboards.sh 2>/dev/null; then exit 1; fi
  test ! -e "$target"
  test -z "$(ls -A /etc/hc/grafana)"
  cp /mon/dashboard.json infra/monitoring/
  bash /src/dashboards.sh
  bash /src/dashboards.sh
  cmp /mon/dashboard.json "$target/pair.json"
  cmp /mon/detail.json "$target/detail.json"
  echo changed > infra/monitoring/detail.json
  if bash /src/dashboards.sh >/dev/null; then exit 1; fi
  cmp /mon/dashboard.json "$target/pair.json"
  cmp /mon/detail.json "$target/detail.json"
)
bash /test/firewall-test.sh
bash /src/check-copy.sh
'
