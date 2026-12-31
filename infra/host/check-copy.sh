#!/bin/bash
# Run exclusively on a disposable networkless test host.
set -euo pipefail
[[ -f /.dockerenv && ! -e /var/lib/hc-incoming ]]
mkdir /var/lib/hc-incoming
cd "$(mktemp -d)"
age-keygen -o key 2>/dev/null
age-keygen -y key >recipient
echo 'test data' >source
age -R recipient -o sealed source
digest=$(sha256sum sealed | cut -c1-64)
name=wal-00000001000000000000000A
for _ in 1 2; do
  [[ $(SSH_ORIGINAL_COMMAND="$name $digest" /src/receive.sh <sealed) == "$digest" ]]
done
if SSH_ORIGINAL_COMMAND="$name $digest" /src/receive.sh <source; then exit 1; fi
if SSH_ORIGINAL_COMMAND="../$name $digest" /src/receive.sh <sealed; then exit 1; fi
/src/restore-file.sh "/var/lib/hc-incoming/$name.$digest.age" "$digest" key verified
cmp source verified
if /src/restore-file.sh sealed "$digest" key verified; then exit 1; fi
printf 'Encrypted transfer, readback, duplicate and corruption checks passed\n'
