#!/usr/bin/env bash
set -euo pipefail

for status in passed mismatch; do
    source=student_top.v zero=0
    if [[ $status == mismatch ]]; then source=zero_output.v zero=1; fi
    "$IVERILOG" -g2001 -Wall -s tb_fpga_wrapper -Ptb_fpga_wrapper.LAB2=1 \
        -Ptb_fpga_wrapper.ZERO_OUTPUT="$zero" -o build/tb_lab2_"$status" \
        tests/tb_fpga_wrapper.v "$@" "examples/lab2/$source"
    "$VVP" build/tb_lab2_"$status" > "build/lab2-$status.log"
    jq -e --arg status "$status" --rawfile trace "build/lab2-$status.log" \
        --slurpfile vectors examples/lab2/lab2_running_led.json '
        .run_id as $id | .samples.items as $samples |
        .mode == "mock" and .hardware_verified == false and .result_status == $status and
        .samples.run_id == $id and .samples.finished == true and
        .samples.complete == true and .samples.incomplete == false and .samples.has_more == false and
        .samples.next_after == 5 and ($samples | map(.seq) == [1,2,3,4,5]) and
        all($samples[]; .run_id == $id and .elapsed_us == null) and
        ($samples | map(.dout)) == ($trace | split("\n") | map(select(startswith("LED ")) | .[4:])) and
        ($samples | map([.vector_index,.step])) == [[0,0],[1,1],[1,2],[1,3],[2,1]] and
        all($samples[]; .din == $vectors[0][.vector_index].din) and
        .summary.planned == 3 and .summary.executed == 3 and
        .summary.passed == (if $status == "passed" then 3 else 0 end) and
        .summary.failed == 3 - .summary.passed and
        (.tests | map(del(.match,.dout))) == ($vectors[0] | map(del(.reset_before,.description))) and
        (.tests | map(.dout)) == [$samples[0].dout,$samples[3].dout,$samples[4].dout] and
        all(.tests[]; .match == (.expected_dout == .dout))
        ' "examples/lab2/replay-$status.json" >/dev/null
    echo "PASS: Lab 2 UART replay $status"
done
