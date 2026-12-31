#!/bin/bash
# Run exclusively on a disposable networkless test host.
set -euo pipefail
umask 077
[[ $(ls /sys/class/net) == lo && -f /.dockerenv && ! -e /var/lib/hc-incoming ]]
install -d -m 0755 -o root -g root /var/empty/hc-incoming
useradd -r -M -U -d /var/empty/hc-incoming -s /bin/sh hc-incoming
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
work=$(mktemp -d)
cleanup(){
 if [[ -n ${server-} ]]; then kill "$server" 2>/dev/null || true; fi
 rm -rf -- "$work"
}
trap cleanup EXIT
cd "$work"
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
for tag in wal-00000001.history "$name.partial" "$name.00000028.backup" base-20270101T010000Z vault-20270101T010001Z; do
  [[ $(receive "$tag $digest" <sealed) == "$digest" ]]
done
reject receive "$name $digest" <source
plain_digest=$(sha256sum source | cut -c1-64)
reject receive "$name $plain_digest" <source
reject receive "../$name $digest" <sealed
reject receive "$name $digest extra" <sealed
reject receive "$name.partial.extra $digest" <sealed
reject receive "$name $digest" < <(tail -c +2 sealed)
file="/var/lib/hc-incoming/$name.$digest.age"
/src/restore-file.sh "$file" "$digest" key verified
cmp source verified
reject /src/restore-file.sh sealed "$digest" key verified
cmp source verified
reject /src/restore-file.sh sealed "$digest" other wrong
reject /src/restore-file.sh sealed "$(printf '%064d' 0)" key wrong
ln -s verified link
reject /src/restore-file.sh sealed "$digest" key link
ln -s sealed copy
reject /src/restore-file.sh copy "$digest" key wrong
[[ ! -e wrong ]]
[[ -z $(find /var/lib/hc-incoming -name '.pending-*') ]]
[[ -z $(find . -name '*.partial.*') ]]
# Verify the forced command with ephemeral, loopback-only credentials. The
# host configuration path and the non-root receiving account match production.
cfg=/etc/hc/peer-backup
install -d -m 0755 /run/sshd "$cfg"
ssh-keygen -q -t ed25519 -N '' -f "$cfg/host_ed25519"
ssh-keygen -q -t ed25519 -N '' -f client
install -o root -g hc-incoming -m 0640 client.pub "$cfg/authorized_keys"
sed -e 's/@LOCAL@/127.0.0.1/g' -e 's/@PEER@/127.0.0.1/g' /src/sshd.conf >"$cfg/sshd.conf"
printf '[127.0.0.1]:18446 %s\n' "$(cat "$cfg/host_ed25519.pub")" >known_hosts
/usr/sbin/sshd -t -f "$cfg/sshd.conf"
/usr/sbin/sshd -D -e -o LogLevel=ERROR -f "$cfg/sshd.conf" &
server=$!

client=(ssh -F /dev/null -p 18446 -i client -o UserKnownHostsFile=known_hosts
  -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes
  -o ConnectionAttempts=3 -T hc-incoming@127.0.0.1)
[[ $("${client[@]}" "$name $digest" <sealed) == "$digest" ]]
reject "${client[@]}" true </dev/null
printf 'Encrypted transfer, readback, duplicate, wrong key and corruption checks passed\n'
