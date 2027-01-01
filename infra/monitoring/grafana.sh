#!/bin/bash
set -euo pipefail
HC_READER=$(cat "$CREDENTIALS_DIRECTORY/reader")
[[ $HC_READER =~ ^[A-Za-z0-9_-]{43,128}$ ]]
export HC_READER
exec /opt/hc-tools/grafana/bin/grafana server --homepath=/opt/hc-tools/grafana --config=/etc/hc/grafana/grafana.ini
