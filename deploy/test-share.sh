#!/usr/bin/env bash
# Run against "FPGA_SHARE_IP=127.0.0.2 bash deploy/stack.sh share" on Linux.
set -euo pipefail

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
site=https://127.0.0.2:8443
# The loopback test uses a fresh self-signed certificate and sends no credentials.
request=(curl --noproxy '*' --insecure --silent --show-error --max-time 5)

check() {
    local expected=$1 path=$2 status
    shift 2
    status=$("${request[@]}" --output /dev/null --write-out '%{http_code}' "$@" "$site$path")
    if [[ $status != "$expected" ]]; then
        printf 'Expected %s for %s, got %s\n' "$expected" "$path" "$status" >&2
        exit 1
    fi
}

check 200 /
check 200 /api/health/db
check 404 /admin/
check 200 / --interface 127.0.0.3
check 200 /api/health/db --interface 127.0.0.3
check 200 /student_top.v --interface 127.0.0.3
check 404 /admin/ --interface 127.0.0.3
check 401 /api/auth/me --interface 127.0.0.3
check 403 /api/health/db --header 'Host: localhost'
check 403 /api/auth/login --header 'Origin: https://example.org' --json '{}'
check 403 /api/auth/login --header 'Origin: null' --json '{}'
# The correct origin reaches the API, which rejects the empty login form.
check 422 /api/auth/login --header "Origin: $site" --json '{}'
"${request[@]}" --fail "$site/student_top.v" | cmp - "$repo/src/fpga/examples/light-show/student_top.v"
printf 'PASS: multiple clients, session checks, API origin, admin isolation and Verilog example\n'
