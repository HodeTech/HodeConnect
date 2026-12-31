#!/bin/bash
set -euo pipefail
[[ $(cat /etc/hc/side) == b ]] || exit 1
exec 9</etc/hc/keycloak/keycloak.conf
flock -n 9 || exit 1
args=(start --optimized)
if (( $# )); then
  [[ $# == 1 && $1 == import ]] || exit 1
  [[ $(systemctl show hc-keycloak.service --property=ActiveState --value) == inactive ]] || exit 1
  realm="$CREDENTIALS_DIRECTORY/staff-realm.json"
  [[ -f $realm && -s $realm && ! -L $realm ]] || exit 1
  args=(import --optimized --file "$realm" --override=false)
fi
KC_DB_PASSWORD=$(cat "$CREDENTIALS_DIRECTORY/database")
[[ -n $KC_DB_PASSWORD ]] || exit 1
export KC_DB_PASSWORD KC_DB_USERNAME=keycloak
exec /opt/hc-tools/keycloak/bin/kc.sh --config-file=/etc/hc/keycloak/keycloak.conf "${args[@]}"
