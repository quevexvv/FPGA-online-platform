#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
id=$1
kind=$2
target=$3
catalog=${PUBLISHED_TESTS_DIR:-}

# Return 4 for an unavailable catalog entry and 5 for a rejected entry.
[[ $id =~ ^lab-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || exit 5
[[ -n $catalog ]] || exit 4
[[ $catalog == /* ]] || exit 5
normalized=$(realpath -ms -- "$catalog") || exit 5
resolved=$(realpath -m -- "$catalog") || exit 5
[[ $normalized == "$resolved" && $resolved != / && ! -L $resolved ]] || exit 5
if [[ -n ${FPGA_JOBS_ROOT:-} ]]; then
    jobs=$(realpath -e -- "$FPGA_JOBS_ROOT") || exit 1
    [[ $resolved != "$jobs" && $resolved != "$jobs/"* ]] || exit 5
fi
[[ ! -e $resolved || -d $resolved ]] || exit 5
{ exec {catalog_fd}< "$resolved"; } 2>/dev/null || exit 4

entry=/proc/self/fd/$catalog_fd/$id.json
[[ ! -L $entry && ( ! -e $entry || -f $entry ) ]] || exit 5
[[ -r $entry ]] || exit 4
links=$(stat -c %h -- "$entry" 2>/dev/null) || exit 4
[[ $links == 1 ]] || exit 5
# Read at most one byte beyond the limit. The validated bytes are the ones
# kept in the job, even when the catalog later stops serving this version.
: > "$target"
if ! dd if="$entry" iflag=nofollow,nonblock,count_bytes count=65537 status=none > "$target" 2>/dev/null; then
    [[ ! -L $entry ]] || exit 5
    exit 4
fi
bash "$scripts/check-published-test-set.sh" "$target" "$kind" 2>/dev/null || exit 5
