`timescale 1ns/1ps
module student_top (
    input wire clk, reset,
    input wire [9:0] din,
    output reg [17:0] dout
);
    // Draw the strip from left to right: LEDR9..0, then LEDG7..0.
    wire [8:0] left = din[8:0];
    wire [8:0] mirror = {din[0], din[1], din[2], din[3], din[4],
                         din[5], din[6], din[7], din[8]};
    wire [8:0] right = din[9] ? mirror : left;
    always @(posedge clk) begin
        if (reset)
            dout <= 18'b0;
        else
            dout <= {right[7:0], left, right[8]};
    end
endmodule
