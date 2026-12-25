#!/bin/bash
# Render only. The management host has neither a product listener nor a product peer.
set -euo pipefail
cd "$(dirname "$0")"
render() {
  awk -v expected="$2" '
    /^# BEGIN product$/ { if (omit) exit 1; omit=1; blocks++; next }
    /^# END product$/ { if (!omit) exit 1; omit=0; next }
    !omit { print }
    END { if (omit || blocks != expected) exit 1 }
  ' "$1"
}
case "${1-}" in
  haproxy) render haproxy.cfg 1 ;;
  nft) render hc.nft 3 ;;
  *) echo 'Expected haproxy or nft' >&2; exit 1 ;;
esac
