#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
fixtures=examples/published-testsets
check() {
    bash scripts/check-published-test-set.sh "$1" "$2"
}
reject() {
    if check "$temp/vectors.json" "${1:-sequential}" 2>/dev/null; then
        printf 'Accepted invalid published test set (%s)\n' "${change:-file check}" >&2
        exit 1
    fi
}

for kind in combinational sequential; do
    check "$fixtures/$kind.json" "$kind"
done
# shellcheck disable=SC2016
for change in '.[0].extra = 1' 'del(.[0].steps)' '.[0].reset_before = 0' \
    '.[0].vector_index = 1' '.[1].vector_index = 2' '.[0].vector_index = 0.1' \
    '.[0].din = "0x400"' '.[0].din = "0x2AA"' '.[0].din = "0x01"' \
    '.[0].expected_dout = "0x40000"' '.[0].mask = "0x00000"' '.[0].mask = "0x40000"' \
    '.[0].steps = -1' '.[0].steps = 0.5' '.[0].steps = 65536' '.[0].steps = "1"' \
    '.[0:2]' '[.[0] as $v | range(129) | $v + {vector_index:.}]'; do
    jq "$change" "$fixtures/sequential.json" > "$temp/vectors.json"
    reject
done
for change in '.[0].reset_before = true' '.[0].steps = 1'; do
    jq "$change" "$fixtures/combinational.json" > "$temp/vectors.json"
    reject combinational
done
jq -c '[.[0] as $v | range(128) | $v + {vector_index:.,steps:65535}]' \
    "$fixtures/sequential.json" > "$temp/vectors.json"
printf '%*s' "$((65536 - $(stat -c %s "$temp/vectors.json")))" '' >> "$temp/vectors.json"
check "$temp/vectors.json" sequential
printf ' ' >> "$temp/vectors.json"
reject
sed 's/"steps":1/"steps":2,"steps":1/' "$fixtures/sequential.json" > "$temp/vectors.json"
reject
sed 's/"steps":1/"steps":{"nested":2},"steps":1/' "$fixtures/sequential.json" > "$temp/vectors.json"
reject
for steps in 1.0 1.00000000000000001 1e1 01; do
    change="steps token $steps"
    sed "s/\"steps\":1/\"steps\":$steps/" "$fixtures/sequential.json" > "$temp/vectors.json"
    reject
done
cat "$fixtures/sequential.json" "$fixtures/combinational.json" > "$temp/vectors.json"
reject
cp -- "$fixtures/sequential.json" "$temp/vectors.json"
printf '\377' >> "$temp/vectors.json"
reject
cp -- "$fixtures/sequential.json" "$temp/vectors.json"
printf '\000null' >> "$temp/vectors.json"
reject
sed 's/"steps":1,/"steps":1\x00,/' "$fixtures/sequential.json" > "$temp/vectors.json"
reject
echo 'PASS: published test set schema, timing and file limits'
