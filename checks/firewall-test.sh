#!/bin/bash
# Isolated network namespace, real nft, simulated systemd timer delivery.
set -euo pipefail
[[ -f /.dockerenv && $(ls /sys/class/net) == lo && ! -e /etc/hc/side ]]
mkdir -p /etc/hc/network
cd /etc/hc/network
echo a >/etc/hc/side
systemctl(){ local action=$1; [[ $action == stop || $action == is-active ]]; }
systemd-run(){ local option=$1; [[ $option == --collect ]]; }
export -f systemctl systemd-run
run_rule(){ local action=$1; shift; bash /src/firewall.sh "$action" "$pin" "$@"; }
# Only the local IPv6 route lookup is simulated in this loopback namespace.
# shellcheck disable=SC2329  # Invoked by the child bash running firewall.sh.
ip(){
 [[ $* == "-6 -o route get 2001:db8::3 uid 10" || $* == "-6 -o route get 2001:db8::4 uid 11" ]] || return 1
 [[ $HC_TEST_ROUTE != missing ]] || return 2
 printf '%s\n' "$HC_TEST_ROUTE"
}
export -f ip
export HC_TEST_ROUTE
cp /test/closed-a.nft host.nft
pin=$(sha256sum host.nft|cut -c1-64)
for HC_TEST_ROUTE in missing "" "dev eth1 src 2001:db8::1" "dev eth0 src fe80::1"; do
 if run_rule stage; then exit 1; fi
 [[ ! -e /run/hc-firewall/pending ]]
done
HC_TEST_ROUTE="via fe80::1 dev eth0 src 2001:db8::1 metric 100"
run_rule check
unset -f ip
cp /test/a.nft host.nft
pin=$(sha256sum host.nft|cut -c1-64)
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
