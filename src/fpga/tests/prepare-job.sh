#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
id=$(jq -r '.run_id' examples/manifest.json)

upload() {
    input=$root/$1/input
    work=$root/$1/work
    mkdir -p -- "$input/src" "$work"
    cp -- examples/manifest.json "$input/manifest.json"
    cp -- examples/counter/student_top.v "$input/src/student_top.v"
}

reject() {
    local expected=${2:-2} code=0 message
    message=$(bash scripts/prepare-job.sh "$input" "$work" "$id" 2>&1) || code=$?
    if [[ $code != "$expected" || $message != *"invalid_input: $1"* || -e $work/quartus ]]; then
        printf 'FAIL: expected invalid_input for %s, got %s: %s\n' "$input" "$code" "$message" >&2
        exit 1
    fi
}

upload valid
bash scripts/prepare-job.sh "$input" "$work" "$id"
cmp quartus/wrapper_base.qsf "$work/quartus/wrapper_base.qsf"
cmp quartus/wrapper.sdc "$work/quartus/wrapper.sdc"
cmp testsets/counter-v1.json "$work/test-set.json"
grep -Fxq 'set_global_assignment -name VERILOG_FILE ../../input/src/student_top.v' "$work/quartus/job.qsf"
[[ ! -e $work/quartus/c5g-hex.qsf && ! -e $work/hdl/light_show.v ]]

upload light-show
jq '.test_set="light-show-v1"' examples/manifest.json > "$input/manifest.json"
cp -- examples/light-show/student_top.v "$input/src/student_top.v"
bash scripts/prepare-job.sh "$input" "$work" "$id"
cmp testsets/light-show-v1.json "$work/test-set.json"
cmp quartus/c5g-hex.qsf "$work/quartus/c5g-hex.qsf"
cmp hdl/light_show.v "$work/hdl/light_show.v"
grep -Fxq 'source c5g-hex.qsf' "$work/quartus/job.qsf"
grep -Fxq 'set_global_assignment -name VERILOG_MACRO "C5G_LIGHT_SHOW=1"' "$work/quartus/job.qsf"
grep -Fxq 'set_global_assignment -name VERILOG_FILE ../hdl/light_show.v' "$work/quartus/job.qsf"
grep -Fq 'hex0[*] hex1[*] hex2[*] hex3[*]' "$work/quartus/wrapper.sdc"

upload systemverilog
mv -- "$input/src/student_top.v" "$input/src/unused.v"
sed -i 's/module student_top/module unused/' "$input/src/unused.v"
jq '.sources += ["src/unused.v"]' examples/systemverilog/manifest.json > "$input/manifest.json"
cp -- examples/systemverilog/student_top.sv "$input/src/student_top.sv"
bash scripts/prepare-job.sh "$input" "$work" "$id"
grep -Fxq 'set_global_assignment -name SYSTEMVERILOG_FILE ../../input/src/student_top.sv' "$work/quartus/job.qsf"
grep -Fxq 'set_global_assignment -name VERILOG_FILE ../../input/src/unused.v' "$work/quartus/job.qsf"

upload unsupported-systemverilog
jq '.sources = ["src/student_top.v"]' examples/systemverilog/manifest.json > "$input/manifest.json"
sed '/always_ff/i\import "DPI-C" function int unsupported();' \
    examples/systemverilog/student_top.sv > "$input/src/student_top.v"
reject 'HDL does not elaborate' 3

upload combinational
jq '.kind="combinational" | .test_set="combinational-v1"' examples/manifest.json > "$input/manifest.json"
cp -- examples/combinational/student_top.v "$input/src/student_top.v"
bash scripts/prepare-job.sh "$input" "$work" "$id"
cmp testsets/combinational-v1.json "$work/test-set.json"

case_number=0
for filter in '.sources=["../escape.v"]' '.sources=["/absolute.v"]' '.sources=["src/./student_top.v"]' \
    '.sources=["src/student_top.v\n"]' '.sources += .sources' '.sources=["src/project.qsf"]' \
    '.schema_version="1"' '.top="fpga_wrapper"' '.uart_device="/dev/null"' \
    '.language="systemverilog"' '.schema_version=2' '.schema_version=2 | .language="vhdl"' \
    '.sources=["src/student_top.sv"]' \
    '.schema_version=2 | .language="verilog" | .sources=["src/student_top.sv"]' \
    '.run_id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"' '.test_set="counter-v1\n"'; do
    upload "invalid-$case_number"
    jq "$filter" examples/manifest.json > "$input/manifest.json"
    reject 'manifest does not match the contract'
    case_number=$((case_number + 1))
done

upload multiple
cat examples/manifest.json >> "$input/manifest.json"
reject 'expected one JSON manifest'
upload unknown
jq '.test_set="unknown"' examples/manifest.json > "$input/manifest.json"
reject 'unknown test set'
upload wrong-kind
jq '.kind="combinational"' examples/manifest.json > "$input/manifest.json"
reject 'combinational jobs require zero-step vectors'
upload missing
mv -- "$input/src/student_top.v" "$root/missing.v"
reject 'missing source'
upload symlink
ln -s -- "$root/missing.v" "$input/src/outside.v"
reject 'upload contains a link'
upload directory-link
mv -- "$input/src" "$root/outside"
ln -s -- "$root/outside" "$input/src"
reject 'upload contains a link'
upload hardlink
ln -- "$root/missing.v" "$input/src/outside.v"
reject 'upload contains a link'
upload extra
touch -- "$input/wrapper_base.qsf"
reject 'upload contains undeclared files'
upload include
printf '\140include "/outside.v"\n' >> "$input/src/student_top.v"
reject 'external file references' 3
upload duplicate-module
cat hdl/fpga_wrapper.v >> "$input/src/student_top.v"
reject 'HDL does not elaborate' 3
upload port-width
sed 's/\[9:0\]/[8:0]/' examples/counter/student_top.v > "$input/src/student_top.v"
reject 'student_top has incorrect ports' 3
upload output-direction
cat > "$input/src/student_top.v" <<'VERILOG'
module student_top(input clk, reset, input [9:0] din, input [17:0] dout);
endmodule
VERILOG
reject 'student_top has incorrect ports' 3
upload input-direction
cat > "$input/src/student_top.v" <<'VERILOG'
module student_top(input clk, reset, output [9:0] din, output [17:0] dout);
assign din = 0;
assign dout = 0;
endmodule
VERILOG
reject 'student_top has incorrect ports' 3

upload limits
jq '.sources += [range(1;16) | "src/extra-\(.).v"]' examples/manifest.json > "$input/manifest.json"
for i in {1..15}; do touch -- "$input/src/extra-$i.v"; done
size=$(stat -c %s -- "$input/manifest.json")
printf '%*s' "$((4096 - size))" '' >> "$input/manifest.json"
size=$(stat -c %s -- "$input/src/student_top.v")
printf '//%*s\n' "$((65536 - size - 3))" '' > "$input/src/extra-1.v"
bash scripts/prepare-job.sh "$input" "$work" "$id" mock
printf ' ' >> "$input/manifest.json"
reject 'manifest exceeds 4096 bytes'
truncate -s 4096 "$input/manifest.json"
printf ' ' >> "$input/src/extra-1.v"
reject 'sources exceed 65536 bytes in total'
jq '.sources += [range(1;17) | "src/extra-\(.).v"]' examples/manifest.json > "$input/manifest.json"
reject 'more than 16 source files'

for count in 128 129; do
    jq --argjson count "$count" '[.[0] | .steps=65535 | . as $vector |
        range($count) as $index | $vector + {vector_index:$index}]' testsets/counter-v1.json > "$root/vectors"
    if [[ $count == 128 ]]; then
        jq -es -f scripts/test-set.jq "$root/vectors" >/dev/null
        jq '.[0].steps=65536' "$root/vectors" > "$root/invalid-steps"
        if jq -es -f scripts/test-set.jq "$root/invalid-steps" >/dev/null; then exit 1; fi
    elif jq -es -f scripts/test-set.jq "$root/vectors" >/dev/null; then
        exit 1
    fi
done
echo 'PASS: upload validation and trusted Quartus workspace'
