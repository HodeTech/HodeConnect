#!/bin/bash
# Only after console recovery and a second non-root VPN login have been tested.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID == 0 && $# == 1 && $1 == verified-admin && $(cat /etc/hc/side) =~ ^[ab]$ ]]
dest=/etc/ssh/sshd_config.d/00-hc.conf
[[ ! -e $dest && ! -L $dest ]]
trap 'rm -f "$dest"; systemctl reload ssh.service' EXIT
install -m 0600 /etc/hc/admin-sshd.conf "$dest"
sshd -t
effective=$(sshd -T)
for rule in "permitrootlogin no" "passwordauthentication no" "kbdinteractiveauthentication no" "pubkeyauthentication yes" "authenticationmethods publickey" "denyusers hc-incoming" "allowtcpforwarding no" "allowagentforwarding no"; do
 grep -Fxq "$rule" <<<"$effective"
done
systemctl reload ssh.service
trap - EXIT
