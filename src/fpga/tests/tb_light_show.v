`timescale 1ns/1ps
module tb_light_show;
localparam BIT_CYCLES = 8;
reg clk = 0, rx = 1;
wire tx;
wire [17:0] led;
wire [6:0] hex0, hex1, hex2, hex3;
wire [27:0] display = ~{hex3, hex2, hex1, hex0};
always #10 clk = ~clk;
fpga_wrapper #(.CLKS_PER_BIT(BIT_CYCLES), .HALF_PERIOD(2)) dut (
    .clk(clk), .rx(rx), .tx(tx), .led(led),
    .hex0(hex0), .hex1(hex1), .hex2(hex2), .hex3(hex3));
// Keep one complete PWM period per envelope tick in simulation.
defparam dut.show.TICK_CYCLES = 255;

wire [7:0] data;
wire valid, framing_error;
uart_rx #(.CLKS_PER_BIT(BIT_CYCLES)) monitor (
    .clk(clk), .reset(1'b0), .rx(tx), .data(data), .valid(valid),
    .framing_error(framing_error), .parity_error());

task exchange;
    input [55:0] request;
    input [63:0] expected;
    integer b, k;
    reg [63:0] reply;
    begin
        for (b = 6; b >= 0; b = b - 1) begin
            rx = 0;
            repeat (BIT_CYCLES) @(negedge clk);
            for (k = 0; k < 8; k = k + 1) begin
                rx = request[8*b+k];
                repeat (BIT_CYCLES) @(negedge clk);
            end
            rx = 1;
            repeat (BIT_CYCLES) @(negedge clk);
        end
        for (b = 0; b < 8; b = b + 1) begin
            @(posedge valid);
            reply = {reply[55:0], data};
            if (framing_error) $fatal(1, "UART framing error");
        end
        if (reply !== expected && expected != 0) $fatal(1, "Response %s expected %s", reply, expected);
        repeat (BIT_CYCLES * 2) @(negedge clk);
    end
endtask

integer vectors, n, steps, edges = 0;
reg [31:0] word_in;
reg [39:0] word_out;
reg [17:0] masks [0:95];
always @(posedge dut.dut_clk) if (!dut.dut_reset) edges = edges + 1;
initial begin
    vectors = $fopen("build/light-show.txt", "r");
    if (!vectors) $fatal(1, "Missing light show vectors");
    repeat (30) @(negedge clk);
    // The readiness probe must not record a frame.
    exchange("1Q0000\n", 0);
    exchange("1S0000\n", "1K00000\n");
    exchange("1Q0000\n", 0);
    if (dut.show.count !== 0) $fatal(1, "Probe started playback");
    exchange("1R0000\n", "1K00000\n");
    for (n = 0; n < 96; n = n + 1) begin
        if ($fscanf(vectors, "%s %d %s", word_in, steps, word_out) != 3 ||
            $sscanf(word_out, "%h", masks[n]) != 1)
            $fatal(1, "Missing frame %0d", n);
        exchange({"1I", word_in, 8'h0a}, "1K00000\n");
        exchange(steps ? "1S0001\n" : "1S0000\n", "1K00000\n");
        if (display !== {7'h38, 7'h5c, 7'h77, 7'h5e}) $fatal(1, "Early playback");
        exchange("1Q0000\n", {"1D", word_out, 8'h0a});
    end
    $fclose(vectors);
end

integer trace, t, p, k;
integer brightness [0:17];
initial begin
    trace = $fopen("build/light-show.trace", "w");
    if (!trace) $fatal(1, "Cannot write preview trace");
    wait (dut.show.playing);
    repeat (255) @(posedge clk);
    for (t = 0; t < 97*16; t = t + 1) begin
        @(negedge clk);
        if (t % 16 == 0) begin
            if (dut.show.frame !== (t / 16) % 96) $fatal(1, "Frame order");
            if (t == 0 && display !== {7'h73, 7'h38, 7'h77, 7'h6e}) $fatal(1, "PLAY");
            if (t == 80*16 && display !== {7'h71, 7'h73, 7'h3d, 7'h77}) $fatal(1, "FPGA");
        end
        if (^display === 1'bx || display == 0) $fatal(1, "Invalid HEX");
        if (t < 96*16) $fwrite(trace, "%07h", display);
        for (p = 0; p < 18; p = p + 1) brightness[p] = 0;
        for (k = 0; k < 255; k = k + 1) begin
            if (k != 0) @(negedge clk);
            for (p = 0; p < 18; p = p + 1) brightness[p] = brightness[p] + led[p];
        end
        for (p = 0; p < 18; p = p + 1) begin
            if ((brightness[p] == 255) !== masks[(t/16)%96][p]) $fatal(1, "LED at tick %0d", t);
            if (t == 16 && p == 9 && brightness[p] != 223) $fatal(1, "Missing trail");
            if (t < 96*16) $fwrite(trace, " %0d", brightness[p]);
        end
        if (t < 96*16) $fdisplay(trace);
    end
    $fclose(trace);
    if (edges != 95) $fatal(1, "Unexpected number of student clock edges");
    exchange("1R0000\n", "1K00000\n");
    if (dut.show.count !== 0 || dut.dout !== 0) $fatal(1, "Restart did not clear show");
    $display("PASS: 96 UART snapshots, PWM trails, HEX, loop and restart");
    $finish;
end
initial begin #30000000; $fatal(1, "Light show timeout"); end
endmodule
