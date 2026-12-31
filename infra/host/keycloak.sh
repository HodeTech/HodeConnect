#!/bin/bash
set -euo pipefail
KC_DB_PASSWORD=$(cat "$CREDENTIALS_DIRECTORY/database")
[[ -n $KC_DB_PASSWORD ]]
export KC_DB_PASSWORD KC_DB_USERNAME=keycloak
exec /opt/hc-tools/keycloak/bin/kc.sh --config-file=/etc/hc/keycloak/keycloak.conf start --optimized
