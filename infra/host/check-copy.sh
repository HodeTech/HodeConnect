#!/bin/bash
# Run exclusively on a disposable networkless test host.
set -euo pipefail
[[ -f /.dockerenv && ! -e /var/lib/hc-incoming ]]
useradd -r -M -U -s /bin/sh hc-incoming
install -d -m 0700 -o hc-incoming -g hc-incoming /var/lib/hc-incoming
receive() {
 SSH_ORIGINAL_COMMAND="$1" runuser -u hc-incoming -- /src/receive.sh
}
reject() {
 if "$@" >/dev/null 2>&1; then
   echo 'Unexpected success' >&2
   exit 1
 fi
}
cd "$(mktemp -d)"
age-keygen -o key 2>/dev/null
age-keygen -o other 2>/dev/null
age-keygen -y key >recipient
echo 'test data' >source
age -R recipient -o sealed source
digest=$(sha256sum sealed | cut -c1-64)
name=wal-00000001000000000000000A
for _ in 1 2; do
  [[ $(receive "$name $digest" <sealed) == "$digest" ]]
done
for tag in wal-00000001.history wal-00000001000000000000000A.00000028.backup base-20270101T010000Z vault-20270101T010001Z; do
  [[ $(receive "$tag $digest" <sealed) == "$digest" ]]
done
reject receive "$name $digest" <source
plain_digest=$(sha256sum source | cut -c1-64)
reject receive "$name $plain_digest" <source
reject receive "../$name $digest" <sealed
reject receive "$name $digest extra" <sealed
reject receive "$name $digest" < <(tail -c +2 sealed)
file="/var/lib/hc-incoming/$name.$digest.age"
/src/restore-file.sh "$file" "$digest" key verified
cmp source verified
reject /src/restore-file.sh sealed "$digest" key verified
reject /src/restore-file.sh sealed "$digest" other wrong
reject /src/restore-file.sh sealed "$(printf '%064d' 0)" key wrong
ln -s verified link
reject /src/restore-file.sh sealed "$digest" key link
ln -s sealed copy
reject /src/restore-file.sh copy "$digest" key wrong
[[ ! -e wrong ]]
[[ -z $(find /var/lib/hc-incoming -name '.pending-*') ]]
[[ -z $(find . -name '*.partial.*') ]]
printf 'Encrypted transfer, readback, duplicate, wrong key and corruption checks passed\n'
