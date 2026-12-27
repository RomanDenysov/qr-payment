/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import {
  epcTextProblem,
  isBic,
  isDigits,
  isHexColor,
  isIsoDate,
  normalizeBic,
  roundToCents,
  unsupportedFields,
} from "./field-rules";

test("rounds half up in decimal, not in binary", () => {
  const cases: [number, number][] = [
    [1.005, 1.01],
    [0.1 + 0.2, 0.3],
    [1.1 * 1.15, 1.27],
    [2.675, 2.68],
    [1.004, 1],
    [0.005, 0.01],
    [0.004, 0],
    [25.5, 25.5],
    [999_999_999.99, 999_999_999.99],
    [123_456_789.125, 123_456_789.13],
  ];
  for (const [input, expected] of cases) {
    expect(roundToCents(input)).toBe(expected);
  }
});

test("a date must exist in the calendar", () => {
  expect(isIsoDate("2028-02-29")).toBe(true);
  for (const bad of [
    "2026-02-29",
    "2026-02-31",
    "2026-13-01",
    "1.2.2026",
    "",
  ]) {
    expect(isIsoDate(bad)).toBe(false);
  }
});

test("a BIC is judged and written trimmed, in upper case", () => {
  expect(normalizeBic(" tatrskbx ")).toBe("TATRSKBX");
  expect(isBic(" tatrskbx ")).toBe(true);
  expect(isBic("TATRSKBXXXX")).toBe(true);
  expect(isBic("TATRSKBX1")).toBe(false);
  expect(isBic("1ATRSKBX")).toBe(false);
});

test("digits and hex colors", () => {
  expect(isDigits("")).toBe(true);
  expect(isDigits("0308")).toBe(true);
  expect(isDigits("12a")).toBe(false);
  expect(isHexColor("#0070f3")).toBe(true);
  expect(isHexColor("#FFFFFF00")).toBe(true);
  expect(isHexColor("red")).toBe(false);
  expect(isHexColor(0)).toBe(false);
});

test("names the filled fields a format cannot carry", () => {
  const data = { bic: "TATRSKBX", purposeCode: "GDDS", variableSymbol: "1" };
  expect(unsupportedFields(data, "epc")).toEqual(["variableSymbol"]);
  expect(unsupportedFields(data, "bysquare")).toEqual(["purposeCode"]);
  expect(unsupportedFields({ variableSymbol: "" }, "epc")).toEqual([]);
});

describe("EPC texts are judged as encoded", () => {
  test("a name without Latin letters says nothing", () => {
    expect(epcTextProblem("Иван Петров", "recipientName")).toBe("unreadable");
    expect(epcTextProblem("Иван И.", "recipientName")).toBe("unreadable");
    expect(epcTextProblem("Ján Novák", "recipientName")).toBeNull();
  });

  test("umlauts count double", () => {
    expect(epcTextProblem("ä".repeat(35), "recipientName")).toBeNull();
    expect(epcTextProblem("ä".repeat(36), "recipientName")).toBe("tooLong");
    expect(epcTextProblem("ä".repeat(71), "paymentNote")).toBe("tooLong");
  });
});
