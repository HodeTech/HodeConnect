#!/bin/bash
# Controlled local table replacement. This does not change Cloud Firewall,
# system routes, SSH, WireGuard keys or other nftables tables.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && ( $# == 2 || ( $# == 3 && $1 == expire ) ) && $2 =~ ^[0-9a-f]{64}$ ]]
install -d -m 0700 /run/hc-firewall
cd /run/hc-firewall
exec 9>lock
flock -w 60 9
tool=/opt/hc-control/infra/host/firewall.sh
verify_ipv6_routes(){
 local file=$1 line device route
 local rule='^oifname "([^"]+)" meta skuid ([0-9]+) ip6 daddr ([0-9a-f:]+) '
 # A fresh IPv4-only pair cannot use the DNS or clock targets of a retained
 # dual-stack pair. Query the local routing table as each service UID.
 while IFS= read -r line; do
  [[ $line == *" ip6 daddr "* ]] || continue
  [[ $line =~ $rule ]] || return 1
  device=${BASH_REMATCH[1]}
  route=$(ip -6 -o route get "${BASH_REMATCH[3]}" uid "${BASH_REMATCH[2]}") || return 1
  [[ " $route " == *" dev $device "* && " $route " =~ " src "[23][0-9a-f]{3}: ]] || return 1
 done <"$file"
}
verify(){
 local target=$1 expected=$2
 [[ -f $target && ! -L $target && $(stat -c%u "$target") == 0 && $(sha256sum "$target"|cut -c1-64) == "$expected" ]]
 case $(cat /etc/hc/side) in
  a) addr=10.238.40.1 ;;
  b) addr=10.238.40.2 ;;
  *) exit 1 ;;
 esac
 grep -Fxq "iifname \"hc-admin\" ip saddr 10.238.40.10 ip daddr $addr tcp dport 22 accept" "$target"
 nft --check -f "$target"
 verify_ipv6_routes "$target" || {
  echo "Verify IPv6 service routes or use approved IPv4 DNS and time destinations." >&2
  return 1
 }
}
if [[ -f committing ]]; then
 if [[ -f /etc/hc/firewall/.next ]]; then mv committing pending; else rm -f committing; fi
fi
case "$1" in
 check) verify /etc/hc/network/host.nft "$2" ;;
 stage)
  [[ ! -f pending ]]
  verify /etc/hc/network/host.nft "$2"
  cp /etc/hc/network/host.nft candidate
  verify candidate "$2"
  nft list tables >existing
  if grep -qx 'table inet hodeconnect' existing; then
   printf 'delete table inet hodeconnect\n' >rollback
   nft list table inet hodeconnect >>rollback
  else
   printf 'delete table inet hodeconnect\n' >rollback
  fi
  # Check the full transition in one disposable nft transaction even if
  # the managed table does not yet exist.
  { cat candidate; printf '\n'; cat rollback; } | nft --check -f -
  unit="hc-firewall-$(cat /proc/sys/kernel/random/uuid)"
  printf '%s %s %s\n' "$2" "$unit" "$(($(cut -d. -f1 /proc/uptime) + 180))" >pending
  systemd-run --collect --unit="$unit" --on-active=180s --timer-property=AccuracySec=1s "$tool" expire "$2" "$unit" || { rm -f pending; exit 1; }
  systemctl is-active --quiet "$unit.timer" || { rm -f pending; exit 1; }
  if ! nft -f candidate; then
    systemctl stop "$unit.timer"
    rm -f pending
    exit 1
  fi
  nft -s list table inet hodeconnect >loaded
  printf 'Verify both management paths before confirming %s within 180 seconds.\n' "$2"
  ;;
 confirm|restore|expire)
  [[ -e pending ]] || { [[ $1 == expire ]] && exit 0; exit 1; }
  read -r digest unit deadline <pending
  if [[ $1 == expire && $unit != "$3" ]]; then exit 0; fi
  [[ $digest == "$2" && $unit =~ ^hc-firewall-[0-9a-f-]{36}$ && $deadline =~ ^[0-9]+$ ]]
  if [[ $1 != confirm ]]; then
    nft -f rollback
  else
    verify candidate "$2"
    nft -s list table inet hodeconnect | cmp - loaded
    install -D -m 0600 candidate /etc/hc/firewall/.next
    systemctl is-active --quiet "$unit.timer"
    (( $(cut -d. -f1 /proc/uptime) < deadline ))
    # An atomic mark lets an already queued timer distinguish a completed commit.
    mv pending committing
    if ! mv -T /etc/hc/firewall/.next /etc/hc/firewall/approved.nft; then
      mv committing pending
      exit 1
    fi
    rm -f committing
  fi
  rm -f pending
  if [[ $1 != expire ]]; then systemctl stop "$unit.timer" || true; fi
  ;;
 *) exit 64 ;;
esac
