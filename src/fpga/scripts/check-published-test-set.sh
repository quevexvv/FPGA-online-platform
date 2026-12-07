#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
file=$1
kind=$2

bytes=$(stat -c %s -- "$file")
(( bytes <= 65536 )) || exit 1
iconv -f UTF-8 -t UTF-8 -- "$file" >/dev/null
jq -es --arg published_kind "$kind" -f "$scripts/test-set.jq" -- "$file" >/dev/null
# All vector fields are scalar. Streaming preserves repeated keys that normal parsing drops.
jq --stream -es 'map(select(length == 2) | .[0]) | length == (unique | length)' -- "$file" >/dev/null
