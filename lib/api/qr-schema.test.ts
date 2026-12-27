/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { qrRequestSchema } from "./qr-schema";

const SK = "SK3112000000198742637541";

function issues(body: Record<string, unknown>) {
  const result = qrRequestSchema.safeParse({ iban: SK, ...body });
  return result.success
    ? []
    : result.error.issues.map((i) => [i.path.join("."), i.message]);
}

test("an IBAN alone is enough", () => {
  expect(qrRequestSchema.parse({ iban: SK })).toEqual({
    currency: "EUR",
    format: "png",
    iban: SK,
    paymentFormat: "bysquare",
    size: 300,
  });
  expect(issues({ iban: undefined })).toEqual([["iban", "IBAN is required"]]);
  expect(issues({ iban: "SK00" })).toEqual([["iban", "Invalid IBAN"]]);
});

test("amounts: float noise is accepted, less than a cent is not", () => {
  expect(issues({ amount: 0.1 + 0.2 })).toEqual([]);
  expect(issues({ amount: 1.005 })).toEqual([]);
  for (const amount of [0, 0.004, -1]) {
    expect(issues({ amount })).toEqual([
      ["amount", "Amount must be at least 0.01"],
    ]);
  }
  expect(issues({ amount: 1_000_000_000 })).toEqual([
    ["amount", "Amount exceeds maximum"],
  ]);
});

test("the messages clients already see", () => {
  expect(issues({ variableSymbol: "12a" })).toEqual([
    ["variableSymbol", "Variable symbol must be digits only"],
  ]);
  expect(issues({ bic: "TATR" })).toEqual([
    ["bic", "BIC must be 8 or 11 characters"],
  ]);
  expect(issues({ paymentDueDate: "31.12.2026" })).toEqual([
    ["paymentDueDate", "Payment due date must be in YYYY-MM-DD format"],
  ]);
  expect(issues({ darkColor: "red" })).toEqual([
    ["darkColor", "Must be a hex color (#RRGGBB or #RRGGBBAA)"],
  ]);
});

test("a date that does not exist is rejected", () => {
  expect(issues({ paymentDueDate: "2026-02-31" })).toHaveLength(1);
});

test("a field the format cannot carry is rejected", () => {
  expect(issues({ purposeCode: "GDDS" })).toEqual([
    ["purposeCode", "purposeCode is not supported for bysquare format"],
  ]);
  expect(issues({ bic: "TATRSKBX" })).toEqual([]);
});

describe("EPC", () => {
  const epc = { paymentFormat: "epc", recipientName: "Max" };

  test("euro and a name", () => {
    expect(issues(epc)).toEqual([]);
    expect(issues({ ...epc, currency: "CZK" })).toEqual([
      ["currency", "EPC format only supports EUR currency"],
    ]);
    expect(issues({ paymentFormat: "epc" })).toEqual([
      ["recipientName", "EPC format requires recipient name"],
    ]);
  });

  test("the texts as they will be encoded", () => {
    const paths = (body: Record<string, unknown>) =>
      issues({ ...epc, ...body }).map(([path]) => path);
    expect(paths({ recipientName: "Иван" })).toEqual(["recipientName"]);
    expect(paths({ recipientName: "ü".repeat(36) })).toEqual(["recipientName"]);
    expect(paths({ paymentNote: "ü".repeat(71) })).toEqual(["paymentNote"]);
    // Still accepted, the QR just has no note.
    expect(paths({ paymentNote: "Оплата" })).toEqual([]);
  });
});
