#!/bin/bash
# Controlled local table replacement. This does not change Cloud Firewall,
# system routes, SSH, WireGuard keys or other nftables tables.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $# == 2 && $2 =~ ^[0-9a-f]{64}$ ]]
install -d -m 0700 /run/hc-firewall
cd /run/hc-firewall
exec 9>lock
flock -w 60 9
tool=/opt/hc-control/infra/host/firewall.sh
verify(){
 local target=$1 expected=$2
 [[ -f $target && ! -L $target && $(stat -c%u "$target") == 0 && $(sha256sum "$target"|cut -c1-64) == "$expected" ]]
 nft --check -f "$target"
}
case "$1" in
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
  unit="hc-firewall-$(cat /proc/sys/kernel/random/uuid)"
  printf '%s %s\n' "$2" "$unit" >pending
  systemd-run --unit="$unit" --on-active=180s --timer-property=AccuracySec=1s "$tool" restore "$2"
  systemctl is-active --quiet "$unit.timer"
  if ! nft -f candidate; then
    systemctl stop "$unit.timer"
    rm -f pending
    exit 1
  fi
  nft -s list table inet hodeconnect >loaded
  nft --check -f rollback
  printf 'Verify both management paths before confirming %s within 180 seconds.\n' "$2"
  ;;
 confirm|restore)
  read -r digest unit <pending
  [[ $digest == "$2" && $unit =~ ^hc-firewall-[0-9a-f-]{36}$ ]]
  if [[ $1 == restore ]]; then
    nft -f rollback
  else
    systemctl is-active --quiet "$unit.timer"
    verify candidate "$2"
    nft -s list table inet hodeconnect | cmp - loaded
    install -D -m 0600 candidate /etc/hc/firewall/approved.nft
    systemctl stop "$unit.timer"
  fi
  rm -f pending
  ;;
 *) exit 64 ;;
esac
