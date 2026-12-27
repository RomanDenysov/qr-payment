/// <reference types="bun" />

import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { PaymentFormData } from "./schema";
import { decodeShareData, encodeShareData } from "./share-link";

const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";
const DEFAULT_BRANDING = {
  bgColor: "#ffffff",
  centerText: "Naskenujte\nbankovou\naplikáciou",
  fgColor: "#000000",
};

/** A link as anyone could write it by hand. */
function link(json: unknown): string {
  return Buffer.from(JSON.stringify(json)).toString("base64url");
}

function payment(json: Record<string, unknown>) {
  return decodeShareData(link({ f: "bysquare", i: SK, ...json }))?.payment;
}

describe("round trip", () => {
  test("PAY by square with a standing order and a design", () => {
    const data: PaymentFormData = {
      amount: 25.5,
      bic: "TATRSKBX",
      constantSymbol: "0308",
      currency: "CZK",
      format: "bysquare",
      iban: "SK31 1200 0000 1987 4263 7541",
      instantPayment: false,
      invoiceId: "F-1",
      paymentDueDate: "2026-12-31",
      paymentNote: "Žltý kôň 🎉",
      periodicity: "monthly",
      recipientName: "Ján Novák",
      specificSymbol: "55",
      standingOrderDay: "31",
      standingOrderLastDate: "2027-12-31",
      variableSymbol: "0012",
    };
    const branding = { bgColor: "#fefefe", centerText: "", fgColor: "#003399" };
    expect(decodeShareData(encodeShareData(data, branding))).toEqual({
      branding,
      payment: data,
    });
  });

  test("the fields of SPAYD and EPC", () => {
    const spayd: PaymentFormData = {
      amount: 0,
      currency: "CZK",
      format: "spayd",
      iban: CZ,
      instantPayment: true,
      spaydReference: "1234567890123456",
    };
    const epc: PaymentFormData = {
      amount: 1,
      currency: "EUR",
      format: "epc",
      iban: "DE89370400440532013000",
      instantPayment: false,
      purposeCode: "GDDS",
      recipientName: "Max",
    };
    for (const data of [spayd, epc]) {
      expect(decodeShareData(encodeShareData(data, DEFAULT_BRANDING))).toEqual({
        branding: DEFAULT_BRANDING,
        payment: data,
      });
    }
  });
});

test("a link made before, as it was sent", () => {
  // {"f":"bysquare","i":"SK3112000000198742637541","a":10,"vs":"123"}
  expect(
    decodeShareData(
      "eyJmIjoiYnlzcXVhcmUiLCJpIjoiU0szMTEyMDAwMDAwMTk4NzQyNjM3NTQxIiwiYSI6MTAsInZzIjoiMTIzIn0"
    )
  ).toEqual({
    branding: DEFAULT_BRANDING,
    payment: {
      amount: 10,
      currency: "EUR",
      format: "bysquare",
      iban: SK,
      instantPayment: false,
      variableSymbol: "123",
    },
  });
});

describe("no payment when it is unclear who gets how much", () => {
  beforeEach(() => {
    spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    spyOn(console, "error").mockRestore();
  });

  test("bad essentials", () => {
    const bad: Record<string, unknown>[] = [
      { f: "swift" },
      { i: undefined },
      { i: 5 },
      { i: "SK3112000000198742637542" },
      { a: "10" },
      { a: -1 },
      { a: 1e12 },
      { a: 0.001 },
      { a: {} },
      { c: "USD" },
      { c: "CZK", f: "epc", n: "Max" },
    ];
    for (const change of bad) {
      expect(payment(change)).toBeUndefined();
    }
  });

  test("not a link at all", () => {
    for (const text of ["", "%%%", "abc", link(null), link([]), link("x")]) {
      expect(decodeShareData(text)).toBeNull();
    }
  });
});

test("a bad optional field is dropped, the rest stays", () => {
  const result = payment({
    a: 5,
    b: "NOTABIC!",
    dd: "2026-02-31",
    inv: ["x"],
    ip: "yes",
    ks: "12345",
    n: { toString: 1 },
    pc: "TOOLONG",
    pn: "x".repeat(141),
    rf: "abc",
    ss: 7,
    vs: "12x",
  });
  expect(result).toEqual({
    amount: 5,
    currency: "EUR",
    format: "bysquare",
    iban: SK,
    instantPayment: false,
  });
});

test("the amount is shown as the QR has it", () => {
  expect(payment({ a: 1.005 })?.amount).toBe(1.01);
});

test("a standing order with a broken part becomes a one-off payment", () => {
  const broken: Record<string, unknown>[] = [
    { po: "hourly" },
    { pd: "8", po: "weekly" },
    { pl: "2027-02-31", po: "monthly" },
    { dd: "2027-02-01", pl: "2027-01-01", po: "monthly" },
  ];
  for (const change of broken) {
    const result = payment(change);
    expect(result).toBeDefined();
    expect(result?.periodicity).toBeUndefined();
    expect(result?.standingOrderDay).toBeUndefined();
    expect(result?.standingOrderLastDate).toBeUndefined();
  }
  expect(payment({ pd: "7", po: "weekly" })?.standingOrderDay).toBe("7");
});

test("one bad color resets both, so the code stays readable", () => {
  const branding = (json: Record<string, unknown>) =>
    decodeShareData(link({ f: "bysquare", i: SK, ...json }))?.branding;
  expect(branding({ bg: "url(x)", fg: "#ffffff" })).toEqual(DEFAULT_BRANDING);
  expect(branding({ ct: 5 })).toEqual(DEFAULT_BRANDING);
  expect(branding({ ct: "x".repeat(5000) })).toEqual(DEFAULT_BRANDING);
});
