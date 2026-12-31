#!/bin/bash
# PostgreSQL 16 archive_command, base copy and OpenBao Raft snapshots.
# Destination key is restricted to receive.sh with no shell or forwarding.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cfg=/etc/hc/archive
kind=${1-}
case "$kind" in
 wal)
  [[ $3 =~ ^([A-F0-9]{24}([.][0-9A-F]{8}[.]backup)?|[A-F0-9]{8}[.]history)$ ]]
  [[ $2 == "pg_wal/$3" && -f $2 && ! -L $2 ]]
  name=$3
  file=$2 ;;
 base)
  name=$(date -u +%Y%m%dT%H%M%SZ)
  pg_basebackup --no-password --pgdata="$work/base" --wal-method=stream --checkpoint=spread --manifest-checksums=SHA256
  pg_verifybackup "$work/base"
  tar -C "$work/base" -cf "$work/base.tar" .
  file=$work/base.tar ;;
 vault)
  name=$(date -u +%Y%m%dT%H%M%SZ)
  BAO_TOKEN=$(cat "$CREDENTIALS_DIRECTORY/token")
  export BAO_TOKEN
  /opt/hc-tools/bao operator raft snapshot save "$work/raft"
  file=$work/raft ;;
 *) exit 64 ;;
esac
[[ -s $file ]]
age -R "$cfg/recipients" -o "$work/sealed" "$file"
digest=$(sha256sum "$work/sealed" | cut -c1-64)
# Never use an operator agent or the public SSH interface.
result=$(ssh -F "$cfg/ssh" -o BatchMode=yes -o ForwardAgent=no -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=8 -o ServerAliveInterval=10 -o ServerAliveCountMax=3 hc-archive "$kind-$name" "$digest" <"$work/sealed")
[[ $result == "$digest" ]]
printf '%s %s %s %s\n' "$kind" "$name" "$digest" "$(stat -c%s "$work/sealed")"
