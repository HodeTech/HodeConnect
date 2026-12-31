#!/bin/bash
# Run on B only with short-lived PKI administration. Requires the offline-signed
# intermediate already installed in pki/ and independent audit devices.
set -euo pipefail
umask 077
export PATH=/opt/hc-tools:/usr/bin:/bin
[[ $(cat /etc/hc/side) == b && $BAO_ADDR == https://vault.hodeconnect.internal:8200 && -s $BAO_CACERT ]]
[[ -z ${BAO_SKIP_VERIFY-} ]]
bao audit list -format=json | jq -e 'keys | length >= 2' >/dev/null
for role in panel kimlik archive vault db-panel db-identity; do
 name="$role.hodeconnect.internal"
 case $role in
 db-panel) name=db.panel.hodeconnect.internal ;;
 db-identity) name=db.kimlik.hodeconnect.internal ;;
 esac
 bao write "pki/roles/hc-$role" allowed_domains="$name" allow_bare_domains=true allow_subdomains=false allow_glob_domains=false allow_localhost=false allow_ip_sans=false allow_wildcard_certificates=false allow_any_name=false client_flag=false server_flag=true use_csr_common_name=false use_csr_sans=false enforce_hostnames=true ttl=168h max_ttl=168h key_type=ec key_bits=256 >/dev/null
 printf 'path "pki/sign/hc-%s" { capabilities = ["update"] }\n' "$role" | bao policy write "hc-$role" - >/dev/null
done
printf 'path "sys/storage/raft/snapshot" { capabilities = ["read"] }\n' | bao policy write hc-snapshot - >/dev/null
