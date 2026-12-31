`timescale 1ns/1ps
// Record only the settled words also returned by the UART query.
// The display runs on the board clock even when the student clock stops.
module light_show #(parameter integer TICK_CYCLES = 390625) (
    input wire clk, reset, restart, capture,
    input wire [17:0] snapshot,
    output wire [17:0] led,
    output wire [6:0] hex0, hex1, hex2, hex3
);
    localparam FRAMES = 96;
    reg [17:0] frames [0:FRAMES-1];
    reg [17:0] pixels;
    reg [6:0] count, frame;
    reg recording;
    wire playing = count == FRAMES;
    reg [18:0] divider;
    reg [3:0] phase;
    reg [7:0] pwm;
    wire tick = divider == TICK_CYCLES - 1;
    wire last_capture = recording && capture && count == FRAMES - 1;

    // Synchronous read allows Quartus to infer block RAM.
    always @(posedge clk) pixels <= frames[frame];

    always @(posedge clk) begin
        if (reset || restart) begin
            recording <= !reset;
            count <= 0;
        end else if (recording && capture) begin
            frames[count] <= snapshot;
            count <= count + 1'b1;
            if (last_capture) recording <= 0;
        end
    end

    // Two opposite heads move through LEDR9..0, LEDG7..0 and wrap to LEDR9.
    // At 128 ticks/s, advancing 3/32 of a lamp each tick gives 8 laps in 12 s.
    reg [8:0] chase;
    reg [4:0] fraction;
    wire [5:0] advance = {1'b0, fraction} + 6'd3;
    always @(posedge clk) begin
        if (reset || restart || last_capture) begin
            divider <= 0;
            phase <= 0;
            frame <= 0;
            chase <= 9'b100000000;
            fraction <= 0;
        end else if (tick) begin
            divider <= 0;
            fraction <= advance[4:0];
            if (advance[5]) chase <= {chase[0], chase[8:1]};
            if (playing) begin
                phase <= phase + 1'b1;
                if (phase == 15) frame <= frame == FRAMES - 1 ? 7'd0 : frame + 1'b1;
            end
        end else divider <= divider + 1'b1;
    end

    // Crossfade between adjacent lamps. Only recorded ones reach full brightness.
    // All four taps use the same PWM counter as the recorded image, so OR takes the maximum.
    wire [17:0] heads = {chase, chase};
    wire [17:0] glow =
        ((pwm < 8'd6 * fraction) ? {heads[0], heads[17:1]} : 18'd0) |
        ((pwm < 8'd192 - 8'd4 * fraction) ? heads : 18'd0) |
        ((pwm < 8'd64 - fraction - (fraction >> 1)) ? {heads[16:0], heads[17]} : 18'd0) |
        ((pwm < 8'd16 - (fraction >> 1)) ? {heads[15:0], heads[17:16]} : 18'd0);

    // Full brightness on attack, exponential decay for a soft moving trail.
    // The fractional term rounds up so that a dark pixel reaches zero.
    reg [7:0] intensity [0:17];
    wire [17:0] bar = 18'h3ffff << (16 - count / 6);
    wire [17:0] progress = recording ? {bar[7:0], bar[17:8]} : 18'd0;
    integer i;
    always @(posedge clk) begin
        if (reset) pwm <= 0;
        else pwm <= pwm == 254 ? 8'd0 : pwm + 1'b1;
        for (i = 0; i < 18; i = i + 1) begin
            if (!playing || reset || restart) intensity[i] <= 0;
            else if (tick) begin
                if (pixels[i]) intensity[i] <= 255;
                else intensity[i] <= intensity[i] - (intensity[i] >> 3) - (|intensity[i][2:0]);
            end
        end
    end
    genvar p;
    generate for (p = 0; p < 18; p = p + 1) begin : lamps
        assign led[p] = glow[p] | (playing ? (pwm < intensity[p]) : progress[p]);
    end endgenerate

    // Active-high glyphs, a..g in bits 0..6. Invert only at the pins.
    localparam [27:0] LOAD = {7'h38, 7'h5c, 7'h77, 7'h5e};
    localparam [27:0] PLAY = {7'h73, 7'h38, 7'h77, 7'h6e};
    localparam [27:0] FPGA = {7'h71, 7'h73, 7'h3d, 7'h77};
    function [6:0] orbit;
        input [2:0] position;
        begin
            case (position)
                0: orbit = 7'h21;
                1: orbit = 7'h03;
                2: orbit = 7'h06;
                3: orbit = 7'h0c;
                4: orbit = 7'h18;
                default: orbit = 7'h30;
            endcase
        end
    endfunction
    function [6:0] wave;
        input [2:0] position;
        begin
            case (position)
                0, 1: wave = 7'h01;
                2, 7: wave = 7'h41;
                3, 6: wave = 7'h48;
                default: wave = 7'h08;
            endcase
        end
    endfunction
    wire [2:0] step = frame[2:0];
    wire [3:0] spin = frame[3:0] % 4'd6;
    wire [6:0] front = orbit(spin);
    wire [6:0] back = orbit(5 - spin);
    reg [27:0] display;
    always @* begin
        case (frame[6:4])
            0: display = PLAY;
            1: display = {front, back, front, back};
            2: display = {wave(step), wave(step - 2), wave(step - 4), wave(step - 6)};
            3: display = {back, front | back, front | back, back};
            4: display = {wave(step), wave(step + 3), wave(step + 3), wave(step)};
            default: display = FPGA;
        endcase
    end
    reg [27:0] digits;
    always @(posedge clk) begin
        if (reset || restart || !playing) digits <= LOAD;
        else if (tick) digits <= display;
    end
    assign {hex3, hex2, hex1, hex0} = ~digits;
endmodule
