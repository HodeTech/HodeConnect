#!/bin/bash
# Parse only. No interfaces, firewall, services or cloud connections are modified.
set -euo pipefail
cd "$(dirname "$0")/.."
haproxy -c -f infra/host/haproxy.cfg
systemd-analyze verify infra/host/hc-identity@.service infra/host/hc-identity@.timer infra/delivery/hc-pull.{path,service}
for peer in staff product; do
  octet=10 port=51820
  if [[ "$peer" == product ]]; then octet=20 port=51821; fi
  file="infra/host/hc-$peer.conf.example"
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
