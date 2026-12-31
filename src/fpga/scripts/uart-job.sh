#!/usr/bin/env bash
set -euo pipefail

uart=$1
port=$2
timeout=$3

collect_replies() {
    local directory=$1 id=$2 vectors=$3 seq=0 index=0 line step elapsed dout
    local recording=true
    # shellcheck source=scripts/run-state.sh
    source "${BASH_SOURCE[0]%/*}/run-state.sh"
    if ! mkdir -m 700 -- "$directory"; then
        recording=false
        echo 'Sample directory unavailable' >&2
    fi
    while IFS= read -r line; do
        case "$line" in
            'T '*)
                (( ++seq ))
                if [[ $recording == false ]]; then continue; fi
                read -r _ step elapsed dout <<< "$line"
                # shellcheck disable=SC2016
                if ! write_run_json "$directory/$seq.json" --arg run_id "$id" \
                    --argjson seq "$seq" --argjson vector_index "$index" \
                    --argjson step "$step" --argjson elapsed "$elapsed" --arg dout "$dout" \
                    --slurpfile vectors "$vectors" '
                    {run_id:$run_id, seq:$seq, vector_index:$vector_index, step:$step,
                     elapsed_us:(if $elapsed < 0 then null else $elapsed end),
                     din:$vectors[0][$vector_index].din, dout:$dout}'; then
                    recording=false
                    echo 'Sample recording interrupted' >&2
                fi
                ;;
            *)
                printf '%s\n' "$line"
                if [[ $line == 'D '* ]]; then (( ++index )); fi
                ;;
        esac
    done
}

case "$4" in
    probe)
        # udev can set the owner and mode after the device node appears.
        # The stage watchdog bounds both waits.
        while [[ ! -c $port || ! -r $port || ! -w $port ]]; do
            if [[ -e $port && ! -c $port ]]; then echo 'UART path is not a character device' >&2; exit 2; fi
            sleep .1
        done
        # A fresh serial_open flushes stale bytes. Require both reply types
        # from the current protocol without advancing the student clock.
        printf '%s\n' read 'step 0000' read | "$uart" "$port" "$timeout"
        ;;
    vectors)
        # Raw replies can include hidden tests. Keep them in the private job workspace.
        if [[ $# == 9 ]]; then
            "$uart" "$port" "$timeout" < "$5" | collect_replies "$7" "$8" "$9" > "$6"
        else
            "$uart" "$port" "$timeout" < "$5" > "$6"
        fi
        ;;
    *) exit 2 ;;
esac
