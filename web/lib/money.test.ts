import { describe, expect, it } from "vitest";
import { AmountError, formatAmount, parseAmount, parsePercent, splitAmount } from "./money";

describe("money", () => {
  it("parses with 6 decimals and rejects bad input", () => {
    expect(parseAmount("100")).toBe(100_000_000n);
    expect(parseAmount("0.000001")).toBe(1n);
    expect(parseAmount("1,000.5")).toBe(1_000_500_000n);
    for (const bad of ["0", "0.0", "-1", "1.0000001", "abc", "", "1e6"])
      expect(() => parseAmount(bad)).toThrow(AmountError);
  });

  it("formats without losing precision", () => {
    expect(formatAmount(100_000_000n)).toBe("100.00");
    expect(formatAmount(1_234_567_891n)).toBe("1,234.567891");
    expect(formatAmount(20_500_000n)).toBe("20.50");
  });

  it("splits like the contract (floor reviewer, remainder developer)", () => {
    expect(splitAmount(100_000_000n, 2000)).toEqual({ reviewer: 20_000_000n, developer: 80_000_000n });
    expect(splitAmount(1_000_001n, 3333)).toEqual({ reviewer: 333_300n, developer: 666_701n });
    expect(() => splitAmount(1n, 2000)).toThrow(AmountError);
    expect(() => splitAmount(100n, 0)).toThrow(AmountError);
    expect(() => splitAmount(100n, 10_000)).toThrow(AmountError);
  });

  it("parses percent to bps", () => {
    expect(parsePercent("20")).toBe(2000);
    expect(parsePercent("12.5")).toBe(1250);
    expect(() => parsePercent("12.345")).toThrow(AmountError);
  });
});
