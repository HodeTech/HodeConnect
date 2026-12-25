#!/bin/bash
# Render only. The management host has neither a product listener nor a product peer.
set -euo pipefail
cd "$(dirname "$0")"
render() {
  local template=$1 expected=$2
  awk -v expected="$expected" '
    /^# BEGIN product$/ { if (omit) exit 1; omit=1; blocks++; next }
    /^# END product$/ { if (!omit) exit 1; omit=0; next }
    !omit { print }
    END { if (omit || blocks != expected) exit 1 }
  ' "$template"
}
case "${1-}" in
  haproxy) render haproxy.cfg 1 ;;
  nft) render hc.nft 3 ;;
  *) echo 'Expected haproxy or nft' >&2; exit 1 ;;
esac
