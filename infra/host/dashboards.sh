#!/bin/bash
# First installation only, called from prepare.sh on B after manifest verification.
set -euo pipefail
umask 077
parent=/etc/hc/grafana
target=$parent/dashboards
[[ $EUID == 0 && -d $parent && ! -L $parent && $(stat -c '%u:%a' "$parent") == 0:750 ]]
[[ ! -L $target ]]
if [[ -e $target ]]; then
  # A live upgrade needs a separate rollout. Only accept an identical retry.
  [[ -d $target && $(stat -c '%u:%a' "$target") == 0:755 ]]
  for file in "$target"/{pair,detail}.json; do
    [[ -f $file && ! -L $file && $(stat -c '%u:%a' "$file") == 0:644 ]]
  done
  cmp -s infra/monitoring/dashboard.json "$target/pair.json"
  cmp -s infra/monitoring/detail.json "$target/detail.json"
  exit 0
fi
stage=$(mktemp -d "$parent/.boards.XXXXXXXX")
trap 'rm -f -- "$stage/pair.json" "$stage/detail.json"; rmdir "$stage"' EXIT
install -m 0644 infra/monitoring/detail.json "$stage/detail.json"
install -m 0644 infra/monitoring/dashboard.json "$stage/pair.json"
chmod 0755 "$stage"
mv -T -- "$stage" "$target"
trap - EXIT
