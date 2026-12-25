#!/bin/bash
# Parse only. No interfaces, firewall, services or cloud connections are modified.
set -euo pipefail
cd "$(dirname "$0")/.."
haproxy -c -f infra/host/haproxy.cfg
grep -Fx '  server local-panel 127.0.0.1:8443 send-proxy-v2' infra/host/haproxy.cfg
grep -Fx '  server local-api 127.0.0.1:3100' infra/host/haproxy.cfg
[[ "$(grep -cE '^\s*bind ' infra/host/haproxy.cfg)" == 2 ]]
for chain in input forward output; do
  grep -Fx "  type filter hook $chain priority -10; policy drop;" infra/host/hc.nft
done
systemd-analyze verify infra/host/hc-identity@.service infra/host/hc-identity@.timer infra/delivery/hc-pull.{path,service}
for peer in staff product; do
  octet=10 port=51820
  if [[ "$peer" == product ]]; then octet=20 port=51821; fi
  file="infra/host/hc-$peer.conf.example"
  if grep -Ei '^[[:space:]]*(SaveConfig|PrivateKey)[[:space:]]*=' "$file" >/dev/null; then exit 1; fi
  grep -Fx "  bind 10.238.$octet.1:443" infra/host/haproxy.cfg
  grep -Fx "Address = 10.238.$octet.1/32" "$file"
  grep -Fx "ListenPort = $port" "$file"
  grep -Fx "AllowedIPs = 10.238.$octet.2/32" "$file"
  [[ "$(grep -cE '^(AllowedIPs|PublicKey) =' "$file")" == 2 ]]
  grep -F "ip saddr 10.238.$octet.2 ip daddr 10.238.$octet.1 tcp dport 443" infra/host/hc.nft
done
# Validate inside a disposable network namespace, including the batch wrapper.
{
  echo 'define public_if = "eth0"'
  echo 'define private_if = "eth1"'
  echo 'define staff_peer = 192.0.2.1'
  echo 'define product_peer = 192.0.2.2'
  echo 'define relay = 192.0.2.3'
  echo 'define private_dns = 10.25.1.3'
  echo 'define private_ntp = 10.25.1.4'
  cat infra/host/hc.nft
} | sudo unshare --net nft --check -f -

# No product port in either layer at first install.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash infra/host/management.sh haproxy > "$work/panel.cfg"
bash infra/host/management.sh nft > "$work/panel.nft"
haproxy -c -f "$work/panel.cfg"
[[ "$(grep -c '^listen ' "$work/panel.cfg")" = 1 ]]
[[ "$(grep -c '^  bind ' "$work/panel.cfg")" = 1 ]]
[[ "$(grep -c '^  iifname .*udp dport 51820 accept' "$work/panel.nft")" = 1 ]]
grep -Fx '  bind 10.238.10.1:443' "$work/panel.cfg"
grep -F "ip saddr \$staff_peer udp dport 51820 accept" "$work/panel.nft"
if grep -E '51821|10[.]238[.]20[.]|local-api|hc-product|product_peer' "$work"/panel.*; then exit 1; fi
{
  echo 'define public_if = "eth0"'
  echo 'define private_if = "eth1"'
  echo 'define staff_peer = 192.0.2.1'
  echo 'define relay = 192.0.2.3'
  echo 'define private_dns = 10.25.1.3'
  echo 'define private_ntp = 10.25.1.4'
  cat "$work/panel.nft"
} | sudo unshare --net nft --check -f -
