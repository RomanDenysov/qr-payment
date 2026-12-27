import { describe, expect, test } from "bun:test";
import { getContrastRatio, getLuminance, isValidHex } from "./contrast";

describe("isValidHex", () => {
  test("six hex digits, with or without the hash, in any case", () => {
    for (const value of ["#000000", "ffffff", "#Ab12eF"]) {
      expect(isValidHex(value)).toBe(true);
    }
  });

  test("short, long, named and empty colors are not valid", () => {
    for (const value of ["#fff", "#ffffff00", "#gggggg", "red", ""]) {
      expect(isValidHex(value)).toBe(false);
    }
  });
});

describe("getLuminance", () => {
  test("black is 0, white is 1, pure channels weigh as WCAG says", () => {
    expect(getLuminance("#000000")).toBe(0);
    expect(getLuminance("#ffffff")).toBeCloseTo(1, 10);
    expect(getLuminance("#ff0000")).toBeCloseTo(0.2126, 10);
    expect(getLuminance("#00ff00")).toBeCloseTo(0.7152, 10);
    expect(getLuminance("#0000ff")).toBeCloseTo(0.0722, 10);
  });
});

describe("getContrastRatio", () => {
  test("black on white is 21, a color on itself is 1", () => {
    expect(getContrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 10);
    expect(getContrastRatio("#003399", "#003399")).toBe(1);
  });

  test("the order of the colors does not matter", () => {
    expect(getContrastRatio("#c2410c", "#ffffff")).toBe(
      getContrastRatio("#ffffff", "#c2410c")
    );
  });

  test("the two greys around the 4.5 limit of WCAG AA", () => {
    expect(getContrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(getContrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
