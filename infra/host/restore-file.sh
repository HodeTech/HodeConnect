#!/bin/bash
# Offline recovery. The selected immutable digest must come from a separate manifest.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ $# == 4 && $2 =~ ^[0-9a-f]{64}$ && -f $1 && ! -L $1 && ! -e $4 && ! -L $4 ]]
part=$(mktemp "$4.partial.XXXXXX")
trap 'rm -f -- "$part"' EXIT
[[ $(sha256sum "$1" | cut -c1-64) == "$2" ]]
age -d -i "$3" -o "$part" "$1"
[[ -s $part ]]
ln -- "$part" "$4"
