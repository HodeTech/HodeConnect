#!/bin/bash
# Provision only a dedicated, independently identified Ubuntu target. Never
# activate network rules, create owner credentials, or start a release here.
set -euo pipefail
umask 077
export PATH=/usr/lib/postgresql/16/bin:/usr/sbin:/usr/bin:/sbin:/bin
cd /opt/hc-control
[[ $EUID == 0 && $# == 2 && $1 =~ ^[ab]$ && $2 =~ ^[a-f0-9]{64}$ ]]
[[ $(sha256sum /etc/machine-id|cut -c1-64) == "$2" ]]
grep -qx 'ID=ubuntu' /etc/os-release
grep -qx 'VERSION_ID="24.04"' /etc/os-release
[[ $(uname -m) == x86_64 ]]
[[ ! -e /etc/hc/side || $(cat /etc/hc/side) == "$1" ]]
# Service accounts must traverse the root-managed configuration directory.
# Never broaden permissions on an existing installation to make this pass.
[[ ! -L /etc/hc && $(stat -c '%u:%g:%a' /etc/hc) =~ ^0:0:(711|755)$ ]]
manifest="/etc/hc/approved-$1.sha256"
[[ $(pwd -P) == /opt/hc-control && -f $manifest && ! -L $manifest && $(stat -c%u "$manifest") == 0 && -z $(find "$manifest" -maxdepth 0 -perm /022 -print -quit) ]]
while read -r digest file; do
 [[ $digest =~ ^[0-9a-f]{64}$ && -f $file && -r $file ]]
 [[ $file == /* ]] || file="$PWD/$file"
 [[ $(realpath -e -- "$file") == "$file" ]]
 while [[ $file != / ]]; do
   [[ $(stat -c%u "$file") == 0 && -z $(find "$file" -maxdepth 0 -perm /022 -print -quit) ]]
   file=$(dirname -- "$file")
 done
done <"$manifest"
sha256sum --strict --quiet -c "$manifest"
for file in infra/host/*.{sh,sql,conf,service,socket,timer,rules,hcl,cfg} infra/host/hc-alarm.service.d/dispatch.conf infra/host/hc-backup@vault.service.d/identity.conf infra/host/hc-backup@vault.timer.d/schedule.conf scripts/platform/*.mjs; do
  grep -Fqx "$(sha256sum "$file")" "$manifest"
done
timedatectl show -p NTPSynchronized --value | grep -qx yes
/usr/lib/postgresql/16/bin/postgres --version |grep -q ' 16[.]'
/usr/bin/node -e 'if (+process.versions.node.split(".")[0]!==22)process.exit(1)'
for tool in nft wg wg-quick age haproxy pg_verifybackup pg_basebackup ssh sshd jq flock gzip; do command -v "$tool" >/dev/null; done
if [[ $1 == a ]]; then
 [[ $(dpkg-query -W -f='${Status}' polkitd) == 'install ok installed' ]]
fi
if [[ $1 == b ]]; then
 for tool in /opt/hc-tools/{bao,keycloak/bin/kc.sh,grafana/bin/grafana,alertmanager,prometheus}; do
   [[ -x $tool && -r $tool ]]
   grep -Fqx "$(sha256sum "$tool")" "$manifest"
 done
 command -v java >/dev/null
fi
account(){
 local name=$1
 if ! getent passwd "$name" >/dev/null; then
   useradd -r -U -M -d /nonexistent -s /usr/sbin/nologin "$name"
 fi
 [[ $(id -u "$name") -gt 0 && $(id -u "$name") -lt 1000 && $(id -gn "$name") == "$name" ]]
 [[ $(getent passwd "$name" | cut -d: -f6-7) == /nonexistent:/usr/sbin/nologin ]]
 for group in $(id -Gn "$name"); do
   [[ $group == "$name" || ( $group == hc-health && $name =~ ^hc-(panel|monitor)$ ) ]]
 done
 install -d -m 0750 -o root -g "$name" "/etc/hc/${name#hc-}"
}
install -d -m 0700 /etc/hc-wireguard
install -d -m 0755 -o root /etc/hc/peer-backup
install -d -m 0750 -o root -g postgres /etc/hc/peer-backup/postgres
install -d -m 0755 -o root -g root /var/empty/hc-incoming
if ! getent passwd hc-incoming >/dev/null; then
  useradd -r -U -M -d /var/empty/hc-incoming -s /bin/sh hc-incoming
fi
[[ $(id -u hc-incoming) -ne 0 && $(id -Gn hc-incoming) == hc-incoming ]]
[[ $(getent passwd hc-incoming | cut -d: -f6-7) == /var/empty/hc-incoming:/bin/sh ]]
install -d -m 0700 -o hc-incoming -g hc-incoming /var/lib/hc-incoming
install -d -m 0755 /etc/ssh/sshd_config.d
# Only activate after a second non-root VPN session is verified.
usermod -L hc-incoming
install -m 0600 infra/host/admin-sshd.conf /etc/hc/admin-sshd.conf
local_ip=10.238.30.1
peer_ip=10.238.30.2
if [[ $1 == b ]]; then local_ip=10.238.30.2; peer_ip=10.238.30.1; fi
sed -e "s/@LOCAL@/$local_ip/g" -e "s/@PEER@/$peer_ip/g" infra/host/sshd.conf >/etc/hc/peer-backup/sshd.conf
runuser -u hc-incoming -- test -x /opt/hc-control/infra/host/receive.sh
runuser -u postgres -- test -x /opt/hc-control/infra/host/archive.sh
runuser -u postgres -- test -r /opt/hc-control/infra/host/archive.sh
runuser -u hc-incoming -- test -r /opt/hc-control/infra/host/receive.sh
conf=/etc/postgresql/16/main
[[ -d $conf/conf.d && ! -L $conf/conf.d ]]
install -m 0644 infra/host/postgres.conf "$conf/conf.d/90-hc.conf"
for setting in archive_mode archive_command; do
  value=$(runuser -u postgres -- /usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main -c "config_file=$conf/postgresql.conf" -C "$setting")
  case $setting in
    archive_mode) [[ $value == on ]] ;;
    archive_command) [[ $value == '/opt/hc-control/infra/host/archive.sh wal "%p" "%f"' ]] ;;
    *) exit 1 ;;
  esac
done
local_name(){
 local address=$1 hostname=$2 existing
 existing=$(getent -s files ahostsv4 "$hostname" | awk '{print $1}' | sort -u) || true
 if [[ -z $existing ]]; then printf '%s %s\n' "$address" "$hostname" >>/etc/hosts; fi
 [[ $(getent ahostsv4 "$hostname" | awk '{print $1}' | sort -u) == "$address" ]]
}
if [[ $1 == a ]]; then
 local_name 127.0.0.1 db.panel.hodeconnect.internal
 local_name 127.0.0.2 kimlik.hodeconnect.internal
else
 for name in db.kimlik kimlik vault; do local_name 127.0.0.1 "$name.hodeconnect.internal"; done
fi
account hc-monitor
account hc-alarm
units=(hc-alarm.service hc-monitor.service hc-heartbeat.service hc-heartbeat.timer hc-firewall.service hc-backup-sshd.service hc-backup@.service hc-backup@.timer)
if [[ $1 == a ]]; then
 for runtime in /etc/hc/runtime /opt/hc-runtime; do
   [[ ! -L $runtime ]]
   if [[ ! -e $runtime ]]; then install -d -o root -g root -m 0755 "$runtime"; fi
   [[ -d $runtime && $(stat -c '%u:%g:%a' "$runtime") == 0:0:755 ]]
 done
 getent group hc-health >/dev/null || groupadd -r hc-health
 for name in hc-release hc-trial hc-panel hc-sync hc-archive hc-inventory hc-supervisor-api hc-supervisor-worker hc-supervisor-intake; do account "$name"; done
 install -d -m 0750 -o root -g hc-inventory /etc/hc/inventory/{history,receipts}
 install -d -m 0700 -o hc-archive -g hc-archive /etc/hc/archive/archive
 usermod -aG hc-health hc-monitor
 usermod -aG hc-health hc-panel
 for role in api worker intake; do
   install -d -o root -g hc-supervisor-"$role" -m 0750 /etc/hc/"$role"
 done
 install -d -m 0700 /etc/hc/health
 install -D -m 0644 infra/host/hc-supervisor.rules /etc/polkit-1/rules.d/49-hc-supervisor.rules
 units+=(hc-panel.service hc-release.service hc-trial@.service hc-inventory@.service hc-renew-confirm@.service hc-{sync,audit,renew@,session-intake@,session-worker@}.{service,timer})
 units+=(hc-{api,worker,intake,supervisor}@.service hc-health.service hc-health.timer)
else
 account hc-bao
 account hc-bao-archive
 install -d -m 0750 -o root -g hc-bao-archive /etc/hc/peer-backup/hc-bao-archive
 install -D -m 0644 infra/host/hc-backup@vault.timer.d/schedule.conf /etc/systemd/system/hc-backup@vault.timer.d/schedule.conf
 install -D -m 0644 infra/host/hc-backup@vault.service.d/identity.conf /etc/systemd/system/hc-backup@vault.service.d/identity.conf
 account hc-grafana
 [[ -x /opt/hc-tools/grafana/bin/grafana ]]
 install -m 0640 -o root -g hc-grafana infra/monitoring/grafana.ini /etc/hc/grafana/
 install -D -m 0644 infra/monitoring/dashboard.json /etc/hc/grafana/dashboards/pair.json
 install -D -m 0644 infra/monitoring/detail.json /etc/hc/grafana/dashboards/detail.json
 install -d -m 0755 /etc/hc/grafana/provisioning/{plugins,alerting,notifiers,access-control}
 for kind in dashboards datasources; do
   install -D -m 0644 "infra/monitoring/provisioning/$kind/pair.yaml" "/etc/hc/grafana/provisioning/$kind/pair.yaml"
 done
 install -m 0644 infra/monitoring/hc-grafana.service /etc/systemd/system/
 systemd-analyze verify /etc/systemd/system/hc-grafana.service
 account hc-prometheus
 account hc-alertmanager
 units+=(hc-alarm.socket)
 install -D -m 0644 infra/host/hc-alarm.service.d/dispatch.conf /etc/systemd/system/hc-alarm.service.d/dispatch.conf
 for service in prometheus alertmanager; do
   [[ -x /opt/hc-tools/$service ]]
   install -m 0640 -o root -g "hc-$service" "infra/monitoring/$service.yml" "/etc/hc/$service/"
   install -m 0644 "infra/monitoring/hc-$service.service" /etc/systemd/system/
   systemd-analyze verify "/etc/systemd/system/hc-$service.service"
 done
 install -m 0640 -o root -g hc-prometheus infra/monitoring/rules.yml /etc/hc/prometheus/
 account hc-observer
 install -d -m 0750 -o root -g hc-observer /etc/hc/observer/install
 account hc-keycloak
 units+=(hc-observer.service hc-observer.timer hc-step.service hc-evidence.service)
 install -d -m 0700 -o hc-keycloak -g hc-keycloak /opt/hc-tools/keycloak/data
 install -m 0640 -o root -g hc-keycloak infra/host/keycloak.conf /etc/hc/keycloak/keycloak.conf
 install -m 0640 -o root -g hc-bao infra/host/bao.hcl /etc/hc/bao/bao.hcl
 units+=(hc-bao.service hc-keycloak.service)
fi
for unit in "${units[@]}"; do
 install -m 0644 "infra/host/$unit" "/etc/systemd/system/$unit"
done
for unit in "${units[@]}"; do systemd-analyze verify "/etc/systemd/system/$unit"; done
systemctl daemon-reload
systemd-analyze verify hc-backup@base.service hc-backup@base.timer
if [[ $1 == b ]]; then
 systemd-analyze verify hc-backup@vault.service hc-backup@vault.timer
fi
printf '%s\n' "$1" >/etc/hc/side
chmod 0644 /etc/hc/side
printf 'Prepared host %s. Services remain disabled until independently verified.\n' "$1"
