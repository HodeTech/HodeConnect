#!/bin/bash
# Offline recovery. The selected immutable digest must come from a separate manifest.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
[[ $# == 4 && $2 =~ ^[0-9a-f]{64}$ && -f $1 && ! -L $1 && ! -e $4 && ! -L $4 ]]
[[ -f $3 && ! -L $3 && -O $3 && $(stat -c%a -- "$3") =~ ^[46]00$ ]]
# Hash and decrypt exactly the same private copy, even on removable media.
dir=$(mktemp -d -- "$4.partial.XXXXXX")
trap 'rm -rf -- "$dir"' EXIT
cp -- "$1" "$dir/sealed"
[[ $(sha256sum <"$dir/sealed" | cut -c1-64) == "$2" ]]
age -d -i "$3" -o "$dir/plain" -- "$dir/sealed"
[[ -s $dir/plain ]]
sync -f "$dir/plain"
ln -T -- "$dir/plain" "$4"
if ! sync -f "$(dirname -- "$4")"; then
  if [[ $4 -ef $dir/plain ]]; then rm -f -- "$4"; fi
  exit 1
fi
