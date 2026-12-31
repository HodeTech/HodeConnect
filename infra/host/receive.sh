#!/bin/bash
# Forced SSH command. Preserve distinct ciphertexts on retry; age randomizes.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ $(id -un) == hc-incoming ]]
[[ ${SSH_ORIGINAL_COMMAND-} =~ ^(wal-([A-F0-9]{24}([.][0-9A-F]{8}[.]backup|[.]partial)?|[A-F0-9]{8}[.]history)|(base|vault)-[0-9]{8}T[0-9]{6}Z)\ ([0-9a-f]{64})$ ]]
target=${BASH_REMATCH[1]}
digest=${SSH_ORIGINAL_COMMAND##* }
cd /var/lib/hc-incoming
[[ -O . && $(stat -c%a .) == 700 ]]
part=$(mktemp .pending-XXXXXX)
trap 'rm -f -- "$part"' EXIT
# Reserve 15% of the filesystem for operations. Use a separate short WAL
# lane, so a large weekly base transfer cannot block normal WAL archiving.
lane=full
timeout_seconds=1800
if [[ $target == wal-* ]]; then
  lane=wal
  timeout_seconds=100
fi
exec 9>".lock-$lane"
flock -w 5 9
read -r blocks free bytes < <(stat -f -c '%b %a %S' .)
budget=$(( (free - (blocks * 15 / 100)) * bytes ))
[[ $budget -gt 2097152 ]]
if [[ $lane == wal ]]; then
  # PG16 default segment size is 16 MiB. Leave room for age framing.
  (( budget <= 17825792 )) || budget=17825792
else
  budget=$((budget - 17825792))
fi
[[ $budget -gt 0 ]]
timeout "$timeout_seconds" head -c "$((budget+1))" >"$part"
[[ $(stat -c%s "$part") -le $budget && $(head -c 21 "$part") == age-encryption.org/v1 ]]
[[ $(sha256sum "$part" | cut -c1-64) == "$digest" ]]
file="$target.$digest.age"
sync -f "$part"
if ! ln -T -- "$part" "$file" 2>/dev/null; then
 [[ -f $file && ! -L $file ]]
fi
[[ $(sha256sum "$file" | cut -c1-64) == "$digest" ]]
sync -f .
printf '%s\n' "$digest"
