#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
export FPGA_DISPATCH_LAUNCH=manual

root=$(mktemp -d)
trap 'chmod -R u+w -- "$root"; rm -rf -- "$root"' EXIT
export FPGA_JOBS_ROOT=$root/'jobs root'
mkdir -p -- "$FPGA_JOBS_ROOT/incoming"
incoming=$FPGA_JOBS_ROOT/incoming
runs=$FPGA_JOBS_ROOT/runs
id=$(jq -r '.run_id' examples/manifest.json)

upload() {
    mkdir -p -- "$incoming/$1/src"
    jq --arg id "$1" --arg test_set "${2:-counter-v1}" '.run_id=$id | .test_set=$test_set' \
        examples/manifest.json > "$incoming/$1/manifest.json"
    cp -- examples/counter/student_top.v "$incoming/$1/src/student_top.v"
}
submit() { bin/fpga-dispatch submit --run-id "$1" --mode "$2"; }
status() { bin/fpga-dispatch status --run-id "$1"; }
reject() {
    local expected=$1 code=0
    shift
    "$@" > "$root/rejected.json" 2> "$root/rejected.log" || code=$?
    if [[ $code != "$expected" || -s $root/rejected.json ]]; then
        printf 'FAIL: expected exit %s with no response, got %s (%s)\n' "$expected" "$code" "$*" >&2
        exit 1
    fi
}

reject 2 submit '../unsafe' hardware
reject 2 status "$id"
reject 2 submit "$id" hardware
upload "$id"
submit "$id" hardware > "$root/first.json" & first=$!
submit "$id" hardware > "$root/second.json" & second=$!
wait "$first"
wait "$second"
jq -es --arg id "$id" '
    all(.[]; .schema_version == 1 and .run_id == $id) and
    (map(.disposition) | sort) == ["accepted","existing"]
' "$root/first.json" "$root/second.json" >/dev/null
[[ ! -e $incoming/$id ]]
cmp examples/counter/student_top.v "$runs/$id/input/src/student_top.v"
[[ $(stat -c %a -- "$runs/$id/input/src/student_top.v") == 400 ]]
status "$id" | jq -e --arg id "$id" '
    .run_id == $id and .mode == "hardware" and .state == "starting" and .stage == "dispatch"
' >/dev/null
status "$id" | jq -e --arg kind status -f scripts/contract.jq >/dev/null
submit "$id" hardware | jq -e '.disposition == "existing"' >/dev/null
reject 2 submit "$id" mock
upload "$id"
reject 2 submit "$id" hardware
[[ -d $incoming/$id ]]

partial=aaaaaaaa-bbbb-cccc-dddd-000000000001
mkdir -- "$incoming/$partial"
reject 2 submit "$partial" hardware
grep -q 'invalid_input' "$root/rejected.log"
[[ -d $incoming/$partial && ! -e $runs/$partial && ! -e $runs/.$partial.pending ]]
upload "$partial"
chmod u-w -- "$incoming/$partial/src"
submit "$partial" mock >/dev/null
status "$partial" | jq -e '.mode == "mock"' >/dev/null

symlink=aaaaaaaa-bbbb-cccc-dddd-000000000004
ln -s -- "$runs/$id/input" "$incoming/$symlink"
reject 2 submit "$symlink" hardware
[[ -L $incoming/$symlink && ! -e $runs/$symlink ]]

interrupted=aaaaaaaa-bbbb-cccc-dddd-000000000002
upload "$interrupted"
mkdir -p -- "$runs/.$interrupted.pending/ready/work"
mv -- "$incoming/$interrupted" "$runs/.$interrupted.pending/upload"
submit "$interrupted" hardware > /dev/null
submit "$interrupted" hardware | jq -e '.disposition == "existing"' >/dev/null

mkdir -- "$root/fake"
export REAL_JQ REAL_MV
REAL_JQ=$(command -v jq)
REAL_MV=$(command -v mv)
cat > "$root/fake/jq" <<'FAKE_JQ'
#!/usr/bin/env bash
[[ $* != *'--arg state starting'* ]] || exit 1
exec "$REAL_JQ" "$@"
FAKE_JQ
cat > "$root/fake/mv" <<'FAKE_MV'
#!/usr/bin/env bash
[[ $* != *'.pending/ready '* ]] || exit 1
exec "$REAL_MV" "$@"
FAKE_MV
failure=aaaaaaaa-bbbb-cccc-dddd-000000000003
upload "$failure"
for tool in jq mv; do
    chmod +x -- "$root/fake/$tool"
    PATH="$root/fake:$PATH" reject 1 submit "$failure" hardware
    chmod -x -- "$root/fake/$tool"
    [[ -f $incoming/$failure/manifest.json && ! -e $runs/$failure && ! -e $runs/.$failure.pending ]]
    reject 2 status "$failure"
done
submit "$failure" hardware | jq -e '.disposition == "accepted"' >/dev/null

bad_hdl=aaaaaaaa-bbbb-cccc-dddd-000000000005
upload "$bad_hdl"
printf '%s\n' 'module student_top;' > "$incoming/$bad_hdl/src/student_top.v"
# Terminal HDL failures need no systemd service or physical stand.
FPGA_DISPATCH_LAUNCH=systemd submit "$bad_hdl" hardware | jq -e '.disposition == "accepted"' >/dev/null
status "$bad_hdl" | jq -e '.state == "finished" and .result_status == "invalid_input"' >/dev/null
jq -e --arg kind result -f scripts/contract.jq "$runs/$bad_hdl/output/result.json" >/dev/null
jq -e '.error.code == "hdl_invalid" and (.hardware_verified | not)' \
    "$runs/$bad_hdl/output/result.json" >/dev/null
submit "$bad_hdl" hardware | jq -e '.disposition == "existing"' >/dev/null
[[ ! -e $runs/$bad_hdl/control/started && ! -e $incoming/$bad_hdl ]]
echo 'PASS: submit, status, concurrent retry and registration rollback'

export PUBLISHED_TESTS_DIR=$root/'service catalog'
mkdir -- "$PUBLISHED_TESTS_DIR"
ln -s -- "$PUBLISHED_TESTS_DIR" "$root/linked catalog"
ln -s -- "$PWD/examples/published-testsets/sequential.json" "$PUBLISHED_TESTS_DIR/unused"
export UNEXPECTED_LAUNCH=$root/launched
cat > "$root/fake/systemd-run" <<'SYSTEMD'
#!/usr/bin/env bash
touch -- "$UNEXPECTED_LAUNCH"
exit 1
SYSTEMD
chmod +x -- "$root/fake/systemd-run"
for entry_type in missing malformed symlink hardlink fifo linked-catalog missing-config relative-catalog job-catalog; do
    expected=test_set_invalid
    catalog=$PUBLISHED_TESTS_DIR
    case "$entry_type" in
        missing) suffix=011; expected=test_set_unavailable ;;
        malformed) suffix=012 ;;
        symlink) suffix=013 ;;
        hardlink) suffix=020 ;;
        fifo) suffix=014 ;;
        linked-catalog) suffix=015; catalog=$root/'linked catalog' ;;
        missing-config) suffix=017; catalog=; expected=test_set_unavailable ;;
        relative-catalog) suffix=018; catalog=relative/catalog ;;
        job-catalog) suffix=019; catalog=$incoming ;;
    esac
    id=aaaaaaaa-bbbb-cccc-dddd-000000000$suffix
    entry=$PUBLISHED_TESTS_DIR/lab-$id.json
    case "$entry_type" in
        malformed) printf '[]\n' > "$entry" ;;
        symlink) ln -s -- "$PUBLISHED_TESTS_DIR/unused" "$entry" ;;
        hardlink)
            cp -- examples/published-testsets/sequential.json "$root/hardlink-source.json"
            ln -- "$root/hardlink-source.json" "$entry"
            ;;
        fifo) mkfifo -- "$entry" ;;
    esac
    upload "$id" "lab-$id"
    PATH="$root/fake:$PATH" FPGA_DISPATCH_LAUNCH=systemd PUBLISHED_TESTS_DIR="$catalog" \
        submit "$id" hardware | jq -e '.disposition == "accepted"' >/dev/null
    status "$id" | jq -e '.state == "finished" and .result_status == "internal_error"' >/dev/null
    result=$runs/$id/output/result.json
    jq -e --arg kind result -f scripts/contract.jq "$result" >/dev/null
    jq -e --arg code "$expected" '
        .error.code == $code and .error.stage == "validating" and (.hardware_verified | not)
        and .summary == {planned:0,executed:0,passed:0,failed:0} and .observations == [] and .logs == []
    ' "$result" >/dev/null
    cp -- "$result" "$root/report.json"
    submit "$id" hardware | jq -e '.disposition == "existing"' >/dev/null
    cmp -- "$root/report.json" "$result"
    [[ ! -e $runs/$id/control/started && ! -e $UNEXPECTED_LAUNCH && ! -e $runs/$id/work ]]
done

id=aaaaaaaa-bbbb-cccc-dddd-000000000016
for bad in 'lab-AAAAAAAA-bbbb-cccc-dddd-000000000016' 'lab-../vectors' 'lab-foo'; do
    upload "$id" "$bad"
    reject 2 submit "$id" hardware
    [[ ! -e $runs/$id ]]
done
upload "$id" "lab-$id"
reject 2 submit "$id" mock
[[ ! -e $runs/$id ]]
cp -- examples/published-testsets/sequential.json "$PUBLISHED_TESTS_DIR/lab-$id.json"
printf 'module student_top;\n' > "$incoming/$id/src/student_top.v"
submit "$id" hardware | jq -e '.disposition == "accepted"' >/dev/null
jq -e '.error.code == "hdl_invalid"' "$runs/$id/output/result.json" >/dev/null
[[ ! -e $runs/$id/work ]]
echo 'PASS: published catalog rejection, stable terminal reports and mock isolation'
