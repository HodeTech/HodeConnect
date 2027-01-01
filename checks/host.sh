#!/bin/bash
# Parse only. No interfaces, firewall, services or cloud connections are modified.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f dist/test/platform.test.js ]] || pnpm build
haproxy -c -f infra/host/haproxy.cfg
grep -Fx '  server local-panel 127.0.0.1:8443 send-proxy-v2' infra/host/haproxy.cfg
grep -Fx '  server local-api 127.0.0.1:3100' infra/host/haproxy.cfg
[[ "$(grep -cE '^\s*bind ' infra/host/haproxy.cfg)" == 2 ]]
for chain in input forward output; do
  grep -Fx "  type filter hook $chain priority -10; policy drop;" infra/host/hc.nft
done
systemd-analyze verify infra/host/hc-identity@.service infra/host/hc-identity@.timer infra/delivery/hc-pull.{path,service}
for peer in staff product link admin; do
  remote=2
  case "$peer" in
    staff) octet=10 port=51820 ;;
    product) octet=20 port=51821 ;;
    link) octet=30 port=51822 ;;
    admin) octet=40 port=51823 remote=10 ;;
    *) echo "Unexpected WireGuard peer: $peer" >&2; exit 1 ;;
  esac
  file="infra/host/hc-$peer.conf.example"
  if grep -Ei '^[[:space:]]*(SaveConfig|PrivateKey)[[:space:]]*=' "$file" >/dev/null; then exit 1; fi
  grep -Fx "Address = 10.238.$octet.1/32" "$file"
  grep -Fx "ListenPort = $port" "$file"
  grep -Fx "AllowedIPs = 10.238.$octet.$remote/32" "$file"
  [[ "$(grep -cE '^(AllowedIPs|PublicKey) =' "$file")" == 2 ]]
  grep -F "ip saddr \$${peer}_peer udp dport $port accept" infra/host/hc.nft
  if [[ "$peer" == staff || "$peer" == product ]]; then
    grep -Fx "  bind 10.238.$octet.1:443" infra/host/haproxy.cfg
    grep -F "ip saddr 10.238.$octet.2 ip daddr 10.238.$octet.1 tcp dport 443" infra/host/hc.nft
  fi
done
# Validate inside a disposable network namespace, including the batch wrapper.
{
  echo 'define public_if = "eth0"'
  echo 'define private_if = "eth1"'
  echo 'define staff_peer = 192.0.2.1'
  echo 'define admin_peer = 192.0.2.4'
  echo 'define link_peer = 192.0.2.5'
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
HC_FLEET_FIXTURE="$work/products.cfg" node --test --test-name-pattern='M4e-14' dist/test/platform.test.js
haproxy -c -f "$work/products.cfg"
HC_FIREWALL_FIXTURE="$work/products.nft" node --test scripts/product-network.test.mjs
[[ "$(grep -c '^listen ' "$work/panel.cfg")" = 1 ]]
[[ "$(grep -c '^  bind ' "$work/panel.cfg")" = 1 ]]
[[ "$(grep -c '^  iifname .*udp dport 51820 accept' "$work/panel.nft")" = 1 ]]
grep -Fx '  bind 10.238.10.1:443' "$work/panel.cfg"
grep -Fx '  tcp-request content reject' "$work/panel.cfg"
grep -Fx '  use_backend identity if staff_identity' "$work/panel.cfg"
grep -Fx '  server keycloak 10.238.30.2:18443' "$work/panel.cfg"
grep -F "ip saddr \$staff_peer udp dport 51820 accept" "$work/panel.nft"
grep -F 'ip saddr $link_peer udp dport 51822 accept' "$work/panel.nft"
grep -F 'ip saddr $admin_peer udp dport 51823 accept' "$work/panel.nft"
grep -F 'iifname "hc-admin" ip saddr 10.238.40.10 ip daddr 10.238.40.1 tcp dport 22 accept' "$work/panel.nft"
grep -F 'oifname "hc-link" ip saddr 10.238.30.1 ip daddr 10.238.30.2 tcp dport { 18443, 18444, 18445 } accept' "$work/panel.nft"
[[ "$(grep -c 'iifname "hc-staff" .* dport 53 accept' "$work/panel.nft")" = 2 ]]
[[ "$(grep -c 'iifname \$public_if ' "$work/panel.nft")" = 3 ]]
[[ "$(grep -c 'tcp dport 22 ' "$work/panel.nft")" = 1 ]]
if grep -E '51821|10[.]238[.]20[.]|local-api|hc-product|product_peer' "$work"/panel.*; then exit 1; fi
for profile in panel products; do
{
  echo 'define public_if = "eth0"'
  echo 'define private_if = "eth1"'
  echo 'define staff_peer = 192.0.2.1'
  echo 'define admin_peer = 192.0.2.4'
  echo 'define link_peer = 192.0.2.5'
  echo 'define relay = 192.0.2.3'
  echo 'define private_dns = 10.25.1.3'
  echo 'define private_ntp = 10.25.1.4'
  cat "$work/$profile.nft"
} | sudo unshare --net nft --check -f -
done

HC_PAIR_PARSE="$work" node --test scripts/platform/pair.test.mjs
for node in a b; do
  sudo unshare --net nft --check -f "$work/$node.nft"
done
systemd-analyze verify infra/host/hc-{supervisor,api,worker,intake}@.service infra/host/hc-health.{service,timer}
sudo unshare --net nft --check -f "$work/pair-host.nft"
haproxy -c -f "$work/pair-haproxy.cfg"
