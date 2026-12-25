#!/bin/bash
# Render only. The management host has neither a product listener nor a product peer.
set -euo pipefail
cd "$(dirname "$0")"
case "${1-}" in
  haproxy)
    grep -Fxq 'listen application' haproxy.cfg
    sed '/^listen application$/,$d' haproxy.cfg
    ;;
  nft)
    grep -Fq 'iifname "hc-product"' hc.nft
    sed -e '/product_peer/d' -e '/"hc-product"/d' hc.nft
    ;;
  *) echo 'Expected haproxy or nft' >&2; exit 1 ;;
esac
