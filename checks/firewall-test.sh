#!/bin/bash
# Isolated network namespace, real nft, simulated systemd timer delivery.
set -euo pipefail
[[ -f /.dockerenv && $(ls /sys/class/net) == lo && ! -e /etc/hc/side ]]
mkdir -p /etc/hc/network
cd /etc/hc/network
cp /test/a.nft host.nft
echo a >/etc/hc/side
pin=$(sha256sum host.nft|cut -c1-64)
systemctl(){ [[ $1 == stop || $1 == is-active ]]; }
systemd-run(){ [[ $1 == --collect ]]; }
export -f systemctl systemd-run
run_rule(){ bash /src/firewall.sh "$1" "$pin" "${@:2}"; }
run_rule check
echo b >/etc/hc/side
if run_rule check; then exit 1; fi
echo a >/etc/hc/side
run_rule stage
read -r _ first _ </run/hc-firewall/pending
run_rule restore
run_rule stage
read -r _ second _ </run/hc-firewall/pending
run_rule expire "$first"
[[ -s /run/hc-firewall/pending ]]
run_rule confirm
run_rule expire "$second"
cmp host.nft /etc/hc/firewall/approved.nft
run_rule stage
read -r _ third _ </run/hc-firewall/pending
run_rule expire "$third"
if run_rule confirm; then exit 1; fi
nft list table inet hodeconnect >/dev/null
nft delete table inet hodeconnect
echo "Firewall role, timer isolation, restore and commit checked"
