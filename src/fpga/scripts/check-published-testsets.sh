#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077

if [[ ${FPGA_RUN_CONFIG:-} != /* || ! -r $FPGA_RUN_CONFIG ]]; then
    echo 'Set FPGA_RUN_CONFIG to an absolute path to the C5G stand configuration.' >&2
    exit 2
fi

make all
root=$(realpath -e -- "$(mktemp -d)")
echo "Acceptance artifacts: $root"
export FPGA_JOBS_ROOT=$root/jobs PUBLISHED_TESTS_DIR=$root/catalog FPGA_DISPATCH_LAUNCH=manual
mkdir -p -- "$FPGA_JOBS_ROOT/incoming" "$PUBLISHED_TESTS_DIR" "$root/reports"

uuid() { cat /proc/sys/kernel/random/uuid; }

check_solution() {
    local kind=$1 example=$2 version=$3 expected=$4 id upload run report count
    id=$(uuid)
    upload=$FPGA_JOBS_ROOT/incoming/$id
    run=$FPGA_JOBS_ROOT/runs/$id
    report=$root/reports/$kind-$expected.json
    mkdir -p -- "$upload/src"
    jq --arg id "$id" --arg kind "$kind" --arg version "$version" '
        .run_id=$id | .kind=$kind | .test_set=$version
    ' examples/manifest.json > "$upload/manifest.json"
    if [[ $expected == passed ]]; then
        cp -- "examples/$example/student_top.v" "$upload/src/student_top.v"
        count=4
    else
        cat > "$upload/src/student_top.v" <<'HDL'
module student_top(input wire clk, reset, input wire [9:0] din, output wire [17:0] dout);
    assign dout = {8'd0, din} ^ 18'h3ffff;
endmodule
HDL
        count=0
    fi

    bin/fpga-dispatch submit --run-id "$id" --mode hardware |
        jq -e '.disposition == "accepted"' >/dev/null
    cmp -- "$PUBLISHED_TESTS_DIR/$version.json" "$run/work/test-set.json"
    bin/fpga-dispatch submit --run-id "$id" --mode hardware |
        jq -e '.disposition == "existing"' >/dev/null
    bin/fpga-run --job "$run/input" --output "$run/output" --mode hardware
    cp -- "$run/output/result.json" "$report"
    bin/fpga-dispatch status --run-id "$id" |
        jq -e --arg expected "$expected" '.state == "finished" and .result_status == $expected' >/dev/null
    jq -e --arg kind result -f scripts/contract.jq "$report" >/dev/null
    jq -e --arg expected "$expected" --argjson count "$count" '
        .status == $expected and .hardware_verified and .summary.executed == 4
        and .summary.passed == $count and ([.observations[].vector_index] == [0,1,2,3])
    ' "$report" >/dev/null
    bin/fpga-dispatch cleanup --run-id "$id" | jq -e '.state == "cleaned"' >/dev/null
    [[ -s $report && ! -e $run/output && -f $PUBLISHED_TESTS_DIR/$version.json ]]
    bin/fpga-dispatch submit --run-id "$id" --mode hardware |
        jq -e '.disposition == "existing"' >/dev/null
    printf 'PASS: %s %s (%s)\n' "$kind" "$expected" "$id"
}

for kind in combinational sequential; do
    version=lab-$(uuid)
    cp -- "examples/published-testsets/$kind.json" "$PUBLISHED_TESTS_DIR/$version.json"
    example=$kind
    [[ $kind != sequential ]] || example=counter
    for expected in passed mismatch; do
        check_solution "$kind" "$example" "$version" "$expected"
    done
done
