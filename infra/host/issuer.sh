#!/bin/bash
# Run on B only with short-lived PKI administration. Requires the offline-signed
# intermediate already installed in pki/ and independent audit devices.
set -euo pipefail
umask 077
export PATH=/opt/hc-tools:/usr/bin:/bin
[[ $(cat /etc/hc/side) == b && $BAO_ADDR == https://vault.hodeconnect.internal:8200 && -s $BAO_CACERT ]]
[[ -z ${BAO_SKIP_VERIFY-} ]]
# Two mount names can still point to one destination. Count distinct sinks,
# not names. A raw audit stream must never receive issuance requests.
bao audit list -detailed -format=json | jq -e '
  type == "object" and
  all(.[]; ((.options.log_raw // "false") | tostring) == "false") and
  all(.[]; .running == null or .running == true) and
  any(.[]; .type == "file" and
      (.options.file_path | strings | test("^/var/log/hc-bao/[A-Za-z0-9_-][A-Za-z0-9_.-]*$"))) and
  any(.[]; .type == "syslog" or
     (.type == "socket" and (.options.address | strings | length > 0)))' >/dev/null
# Quiesce any other signers before maintenance. A failed role write must
# leave all managed signers paused, including clients with existing tokens.
roles=(panel kimlik metrics archive vault db-panel db-identity)
signing_policies() {
 local capability=$1 role
 for role in "${roles[@]}"; do
  printf 'path "pki/sign/hc-%s" { capabilities = ["%s"] }\n' "$role" "$capability" | bao policy write "hc-$role" - >/dev/null
 done
}
signing_policies deny
for role in "${roles[@]}"; do
 case $role in
 panel|kimlik|metrics|archive|vault) name="$role.hodeconnect.internal" ;;
 db-panel) name=db.panel.hodeconnect.internal ;;
 db-identity) name=db.kimlik.hodeconnect.internal ;;
 *) exit 64 ;;
 esac
 # OpenBao backdates NotBefore. Include those 30s in the seven-day interval.
 bao write "pki/roles/hc-$role" allowed_domains="$name" allow_bare_domains=true allow_subdomains=false allow_glob_domains=false allow_localhost=false allow_ip_sans=false allow_wildcard_certificates=false allow_any_name=false client_flag=false server_flag=true use_csr_common_name=false use_csr_sans=false enforce_hostnames=true \
   not_before_duration=30s ttl=604770s max_ttl=604770s key_type=ec key_bits=256 >/dev/null
done
signing_policies update
printf 'path "sys/storage/raft/snapshot" { capabilities = ["read"] }\n' | bao policy write hc-snapshot - >/dev/null
