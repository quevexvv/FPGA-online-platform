#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
file=$1
kind=$2

bytes=$(stat -c %s -- "$file")
(( bytes <= 65536 )) || exit 1
# jq can ignore bytes after a literal NUL. Escaped JSON characters are unaffected.
cmp -s -- "$file" <(LC_ALL=C tr -d '\000' < "$file")
iconv -f UTF-8 -t UTF-8 -- "$file" >/dev/null
jq -es --arg published_kind "$kind" -f "$scripts/test-set.jq" -- "$file" >/dev/null
# Compare the number tokens as written, before jq can round a fractional value.
jq -Rse '
    gsub("\"([^\"\\\\]|\\\\.)*\""; "\"\"")
    | all(scan("[+.-]?[0-9]+(?:[.eE][+-]?[0-9]*)*"); test("\\A(0|[1-9][0-9]*)\\z"))
' -- "$file" >/dev/null
# All vector fields are scalar. Streaming preserves repeated keys that normal parsing drops.
jq --stream -es '
    map(select(length == 2) | .[0])
    | all(.[]; length == 2) and length == (unique | length)
' -- "$file" >/dev/null
