#!/bin/bash
# Syntax + data round-trip only. The disposable network namespace has no NIC.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
HC_PAIR_PARSE="$work" node --test scripts/platform/pair.test.mjs
openssl req -newkey rsa:2048 -nodes -x509 -days 1 -subj /CN=kimlik.hodeconnect.internal -keyout "$work/key" -out "$work/ca.pem" 2>/dev/null
docker run --rm --network none --cap-add NET_ADMIN -v "$work:/test:ro" -v "$PWD/infra/host:/src:ro" -v "$PWD/infra/monitoring:/mon:ro" hc-pair-test:local bash -eu -c '
for n in /test/*.nft; do nft --check -f "$n"; done
mkdir -p /opt/hc-control/infra /etc/hc/edge /opt/hc-tools
ln -s /src /opt/hc-control/infra/host
ln -s /mon /opt/hc-control/infra/monitoring
for exe in /usr/bin/node /opt/hc-tools/bao /opt/hc-tools/prometheus /opt/hc-tools/alertmanager; do
  if ! test -e "$exe"; then ln -s /usr/bin/true "$exe"; fi
done
printf "[Service]\nExecStart=/usr/bin/true\n" >/etc/systemd/system/postgresql.service
systemd-analyze verify /src/*.service /src/*.timer /mon/*.service
cp /test/ca.pem /etc/hc/edge/
cat /test/key /test/ca.pem >/etc/hc/edge/identity.pem
haproxy -c -f /src/identity.cfg
haproxy -c -f /test/pair-haproxy.cfg
bash /src/check-copy.sh
'
