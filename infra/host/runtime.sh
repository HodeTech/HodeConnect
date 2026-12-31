#!/bin/bash
# systemd resolves the immutable directory once. Never follow current again
# between checking the signed build and executing its pinned node binary.
set -euo pipefail
export PATH=/usr/bin:/bin
unset NODE_PATH NODE_OPTIONS
[[ $(cat /etc/hc/side) == a ]]
HC_RUNTIME=$(/usr/bin/node /opt/hc-control/scripts/platform/runtime.mjs)
export HC_RUNTIME
case "${1:-}" in
 panel|keycloak|archive)
   [[ $# == 1 ]]
   exec ./node dist/src/staff/main.js "$1" ;;
 api|worker|intake)
   [[ $# == 2 && $2 =~ ^hc_[0-9a-f]{20}$ ]] || exit 1
   exec ./node /opt/hc-control/scripts/platform/supervisor-launch.mjs "$1" "$2" ;;
 *) exit 1 ;;
esac
