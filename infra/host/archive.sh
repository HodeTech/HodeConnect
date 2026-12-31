#!/bin/bash
# PostgreSQL 16 archive_command, base copy and OpenBao Raft snapshots.
# Source keys are per service; neither service has a recovery identity.
set -euo pipefail
umask 077
export PATH=/usr/lib/postgresql/16/bin:/usr/bin:/bin
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
account=$(id -un)
cfg=/etc/hc/peer-backup/$account
kind=${1-}
limit=1800
case "$kind" in
 wal)
  [[ $account == postgres && $# == 3 ]]
  [[ $3 =~ ^([A-F0-9]{24}([.][0-9A-F]{8}[.]backup|[.]partial)?|[A-F0-9]{8}[.]history)$ ]]
  [[ $2 == "pg_wal/$3" && -s $2 && -f $2 && ! -L $2 ]]
  name=$3
  limit=100
  age -R "$cfg/recipients" -o "$work/sealed" "$2" ;;
 base)
  [[ $account == postgres && $# == 1 ]]
  name=$(date -u +%Y%m%dT%H%M%SZ)
  pg_basebackup --no-password --host=/var/run/postgresql --port=5432 --pgdata="$work/base" --wal-method=stream --checkpoint=spread --manifest-checksums=SHA256
  pg_verifybackup "$work/base"
  tar -C "$work/base" -czf - . | age -R "$cfg/recipients" -o "$work/sealed" ;;
 vault)
  [[ $account == hc-bao-archive && $# == 1 ]]
  name=$(date -u +%Y%m%dT%H%M%SZ)
  BAO_TOKEN=$(cat "$CREDENTIALS_DIRECTORY/token")
  [[ -n $BAO_TOKEN ]]
  BAO_TOKEN="$BAO_TOKEN" /opt/hc-tools/bao operator raft snapshot save "$work/raft"
  unset BAO_TOKEN
  [[ -s $work/raft ]]
  age -R "$cfg/recipients" -o "$work/sealed" "$work/raft" ;;
 *) exit 64 ;;
esac
digest=$(sha256sum "$work/sealed" | cut -c1-64)
# Bind SSH identity, host and port independently of all login defaults.
case "$(cat /etc/hc/side)" in
 a) peer=10.238.30.2 ;;
 b) peer=10.238.30.1 ;;
 *) exit 1 ;;
esac
result=$(timeout -k 5 "$limit" ssh -F /dev/null -p 18446 -i "$cfg/key" \
  -o UserKnownHostsFile="$cfg/known_hosts" -o GlobalKnownHostsFile=/dev/null \
  -o BatchMode=yes -o IdentityAgent=none -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ConnectTimeout=8 \
  -o ServerAliveInterval=10 -o ServerAliveCountMax=3 -T \
  "hc-incoming@$peer" "$kind-$name" "$digest" <"$work/sealed")
[[ $result == "$digest" ]]
printf '%s %s %s %s\n' "$kind" "$name" "$digest" "$(stat -c%s "$work/sealed")"
