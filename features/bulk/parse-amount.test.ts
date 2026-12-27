/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { parseAmount } from "./parse-amount";

function amount(text: string) {
  const result = parseAmount(text);
  return result.ok ? result.amount : result.problem;
}

test("decimal comma, decimal point, whole number", () => {
  expect(amount("1,50")).toBe(1.5);
  expect(amount("1.5")).toBe(1.5);
  expect(amount(" 1234,56 ")).toBe(1234.56);
  expect(amount("0,05")).toBe(0.05);
  expect(amount("1500")).toBe(1500);
});

test("thousands separators", () => {
  for (const text of [
    "1 234.50",
    "1 234,50",
    "1\u00a0234,50",
    "1\u202f234,50",
    "1\u2009234,50",
    "1'234.50",
    "1’234.50",
    "1.234,50",
    "1,234.50",
  ]) {
    expect(amount(text)).toBe(1234.5);
  }
  expect(amount("1 234 567,89")).toBe(1_234_567.89);
  expect(amount("1.234.567")).toBe(1_234_567);
  expect(amount("1,234,567")).toBe(1_234_567);
  expect(amount("1 234")).toBe(1234);
});

test("the currency next to the number", () => {
  const cases: [string, number, "CZK" | "EUR"][] = [
    ["25,50 €", 25.5, "EUR"],
    ["€25.50", 25.5, "EUR"],
    ["EUR 25", 25, "EUR"],
    ["1 500,- Kč", 1500, "CZK"],
    ["1500,-", 1500, "CZK"],
    ["99.90CZK", 99.9, "CZK"],
  ];
  for (const [text, value, currency] of cases) {
    expect(parseAmount(text)).toEqual({
      amount: value,
      currency: text === "1500,-" ? undefined : currency,
      ok: true,
    });
  }
});

test("empty means no amount", () => {
  expect(parseAmount("")).toEqual({ ok: true });
  expect(parseAmount(" \u00a0 ")).toEqual({ ok: true });
});

describe("never a guess", () => {
  test("a thousand or three decimals", () => {
    for (const text of ["1,234", "1.234", "12.000", "999,999 €", "1.000 EUR"]) {
      expect(amount(text)).toBe("ambiguous");
    }
  });

  test("more than two decimals", () => {
    for (const text of ["0,125", "1234.567", "1 234,567", "1.2345", "0.004"]) {
      expect(amount(text)).toBe("tooManyDecimals");
    }
  });

  test("zero and negative", () => {
    for (const text of ["0", "0,00", "-5", "-1,50 €", "−5", "-1.234"]) {
      expect(amount(text)).toBe("notPositive");
    }
  });

  test("not an amount", () => {
    for (const text of [
      "abc",
      "10 USD",
      "$10",
      "1e5",
      "12 34",
      "1 23,45",
      "1.23.45",
      "1,234,56",
      "1 234'567",
      "5.",
      ",50",
      "1/2",
      "=A1",
      "€",
      "--5",
      "€50 Kč",
    ]) {
      expect(amount(text)).toBe("unreadable");
    }
  });
});
