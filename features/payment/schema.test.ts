/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { EMPTY_PAYMENT } from "./draft";
import type { PaymentFormData } from "./schema";
import { createPaymentFormSchema } from "./schema";

const schema = createPaymentFormSchema((key) => key);

/** Messages by field; empty when the payment is valid. */
function issues(change: Partial<PaymentFormData>) {
  const result = schema.safeParse({
    ...EMPTY_PAYMENT,
    iban: "SK31 1200 0000 1987 4263 7541",
    recipientName: "Jan Novak",
    ...change,
  });
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [issue.path[0], issue.message])
      );
}

test("a plain payment, amount left empty", () => {
  expect(issues({})).toEqual({});
  expect(issues({ amount: 0.01 })).toEqual({});
});

test("IBAN", () => {
  expect(issues({ iban: "" })).toHaveProperty("iban");
  expect(issues({ iban: "SK3112000000198742637542" })).toEqual({
    iban: "ibanInvalid",
  });
});

test("an amount under a cent is an error, not an empty amount", () => {
  expect(issues({ amount: 0.004 })).toEqual({ amount: "amountMin" });
  expect(issues({ amount: 1_000_000_000 })).toEqual({
    amount: "bysquareMaxAmount",
  });
  expect(issues({ amount: -1 })).toHaveProperty("amount");
});

test("symbols", () => {
  expect(issues({ constantSymbol: "0308", variableSymbol: "0012" })).toEqual(
    {}
  );
  expect(issues({ variableSymbol: "12a" })).toEqual({
    variableSymbol: "digitsOnly",
  });
  expect(issues({ constantSymbol: "12345" })).toEqual({
    constantSymbol: "max4chars",
  });
});

test("BIC in any case, spaces around it aside", () => {
  expect(issues({ bic: " tatrskbx " })).toEqual({});
  expect(issues({ bic: "TATR" })).toEqual({ bic: "bicInvalid" });
});

test("dates must exist", () => {
  expect(issues({ paymentDueDate: "2026-02-28" })).toEqual({});
  expect(issues({ paymentDueDate: "2026-02-31" })).toEqual({
    paymentDueDate: "dueDateInvalid",
  });
});

describe("EPC", () => {
  const epc = { currency: "EUR", format: "epc" } as const;

  test("only euro", () => {
    expect(issues({ ...epc, currency: "CZK" })).toEqual({
      currency: "epcEurOnly",
    });
  });

  test("the name is checked as it will be encoded", () => {
    expect(issues({ ...epc, recipientName: "Jürgen Müller" })).toEqual({});
    expect(issues({ ...epc, recipientName: " " })).toEqual({
      recipientName: "recipientRequired",
    });
    expect(issues({ ...epc, recipientName: "Иван Петров" })).toEqual({
      recipientName: "epcLatinOnly",
    });
    expect(issues({ ...epc, recipientName: "ä".repeat(36) })).toEqual({
      recipientName: "max70chars",
    });
  });

  test("other formats keep such a name", () => {
    expect(issues({ recipientName: "Иван Петров" })).toEqual({});
    expect(issues({ recipientName: "ä".repeat(70) })).toEqual({});
  });
});

test("SPAYD has shorter texts and needs no name", () => {
  const spayd = { currency: "CZK", format: "spayd" } as const;
  expect(issues({ ...spayd, recipientName: "" })).toEqual({});
  expect(
    issues({
      ...spayd,
      paymentNote: "a".repeat(61),
      recipientName: "a".repeat(36),
    })
  ).toEqual({ paymentNote: "max60chars", recipientName: "max35chars" });
});

test("standing order", () => {
  expect(issues({ periodicity: "weekly", standingOrderDay: "8" })).toEqual({
    standingOrderDay: "standingOrderDayInvalid",
  });
  expect(
    issues({
      paymentDueDate: "2026-12-01",
      periodicity: "monthly",
      standingOrderLastDate: "2026-11-01",
    })
  ).toEqual({ standingOrderLastDate: "standingOrderLastDateBeforeFirst" });
});
