#!/bin/bash
# Called by the installer for an approved entry. No service manager privileges for staff.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $(cat /etc/hc/side) == a && $# == 2 && $1 =~ ^hc_[0-9a-f]{20}$ && $2 =~ ^[1-9][0-9]{2,4}$ ]]
[[ $2 -ge 288 && $2 -le 3100 ]]
# Entrypoints traverse only installation-owned parents. Volatile mount contents
# are provisioned after each boot and never inherited from a prior deployment.
for parent in /run/hc-live /run/hc-broker /etc/hc/instances; do
  [[ ! -L $parent && ! -L $parent/$1 ]]
  install -d -o root -g root -m 0711 "$parent" "$parent/$1"
done
for parent in /etc/hc/renew /etc/hc/confirm; do
  install -d -o root -g root -m 0711 "$parent"
done
install -d -o root -g root -m 0700 /etc/hc/handoff "/etc/hc/handoff/$1"
printf 'd /run/hc-broker 0711 root root -\nd /run/hc-live 0711 root root -\n' >/etc/tmpfiles.d/hc-parents.conf
tmpfile="/etc/tmpfiles.d/hc-$1.conf"
tmp=$(mktemp /etc/tmpfiles.d/.hc-XXXXXX)
trap 'rm -f "$tmp"' EXIT
for parent in /run/hc-live /run/hc-broker; do
  printf 'd %s/%s 0711 root root -\n' "$parent" "$1" >>"$tmp"
done
for role in api worker intake renew confirm; do
 name="${role:0:1}-$1"
 if ! getent passwd "$name" >/dev/null; then
   useradd -r -U -M -d /nonexistent -s /usr/sbin/nologin "$name"
 fi
 [[ $(id -u "$name") -gt 0 && $(id -u "$name") -lt 1000 && $(id -Gn "$name") == "$name" ]]
 [[ $(getent passwd "$name" | cut -d: -f6-7) == /nonexistent:/usr/sbin/nologin ]]
 if [[ $role == worker || $role == intake ]]; then
   printf 'd /run/hc-live/%s/%s 0700 %s %s -\n' "$1" "$role" "$name" "$name" >>"$tmp"
   printf 'd /run/hc-broker/%s/%s 0750 root %s -\n' "$1" "$role" "$name" >>"$tmp"
   printf 'd /run/hc-broker/%s/%s/sessions 0700 %s %s -\n' "$1" "$role" "$name" "$name" >>"$tmp"
 fi
 if [[ $role == renew || $role == confirm ]]; then
   install -d -o root -g "$name" -m 0750 "/etc/hc/$role/$1"
   continue
 fi
 install -d -o root -g "$name" -m 0750 "/etc/hc/instances/$1/$role"
 install -d -o root -g root -m 0755 "/etc/systemd/system/hc-$role@$1.service.d"
 printf '[Service]\nMemoryMax=%sM\nMemorySwapMax=0\n' "$(($2 / 3))" >"/etc/systemd/system/hc-$role@$1.service.d/memory.conf"
done
chmod 0644 "$tmp"
mv -T "$tmp" "$tmpfile"
systemd-tmpfiles --create "$tmpfile"
systemctl daemon-reload
