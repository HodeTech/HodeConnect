#!/bin/bash
# Run only as the dedicated archive account via a forced SSH command.
# No remote delete, list, arbitrary pathname, or overwrite. Preserve distinct
# ciphertexts for retried uploads (age uses randomized encryption).
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ ${SSH_ORIGINAL_COMMAND-} =~ ^(wal-([A-F0-9]{24}([.][0-9A-F]{8}[.]backup)?|[A-F0-9]{8}[.]history)|(base|vault)-[0-9]{8}T[0-9]{6}Z)\ ([0-9a-f]{64})$ ]]
target=${BASH_REMATCH[1]}
digest=${BASH_REMATCH[5]}
cd /var/lib/hc-incoming
part=$(mktemp .pending-XXXXXX)
trap 'rm -f -- "$part"' EXIT
timeout 1800 cat >"$part"
[[ -s $part && $(sha256sum "$part" | cut -c1-64) == "$digest" ]]
file="$target.$digest.age"
sync -f "$part"
if ! ln -- "$part" "$file" 2>/dev/null; then
 [[ -f $file && ! -L $file ]]
fi
[[ $(sha256sum "$file" | cut -c1-64) == "$digest" ]]
sync -f .
printf '%s\n' "$digest"
