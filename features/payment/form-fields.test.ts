import { describe, expect, test } from "bun:test";
import { EMPTY_PAYMENT } from "./draft";
import {
  clearedOptionalField,
  requestedFormat,
  shownErrorFields,
  splitOptionalFields,
  suggestionFields,
} from "./form-fields";
import type { PaymentFormData, PaymentRecord } from "./schema";

const IBAN = "SK3112000000198742637541";
const data = (extra: Partial<PaymentFormData> = {}): PaymentFormData => ({
  ...EMPTY_PAYMENT,
  ...extra,
});

describe("optional fields", () => {
  test("show when opted in or filled, in the format's order", () => {
    const { hidden, visible } = splitOptionalFields(
      data({ specificSymbol: "7" }),
      ["bic", "constantSymbol"]
    );
    expect(visible).toEqual(["specificSymbol", "constantSymbol", "bic"]);
    expect(hidden).toEqual(["paymentDueDate", "invoiceId", "periodicity"]);
  });

  test("one the format does not have stays away, also when it holds a value", () => {
    expect(
      splitOptionalFields(data({ format: "epc", specificSymbol: "7" }), ["bic"])
    ).toEqual({ hidden: ["purposeCode"], visible: [] });
  });

  test("taken out, each leaves its empty value", () => {
    expect(clearedOptionalField("bic")).toEqual({ bic: "" });
    expect(clearedOptionalField("instantPayment")).toEqual({
      instantPayment: false,
    });
    expect(clearedOptionalField("periodicity")).toEqual({
      periodicity: "",
      standingOrderDay: "",
      standingOrderLastDate: "",
    });
  });
});

test("a picked suggestion fills everything but the IBAN and the amount", () => {
  const record: PaymentRecord = {
    ...data({ amount: 20, iban: IBAN, recipientName: "Ján Novák" }),
    createdAt: "2026-12-01T10:00:00.000Z",
    id: "1",
    name: "Nájom",
  };
  const fields = suggestionFields(record);
  expect(fields).toMatchObject({
    format: "bysquare",
    recipientName: "Ján Novák",
    variableSymbol: "",
  });
  for (const key of ["amount", "iban", "id", "name", "createdAt"]) {
    expect(fields).not.toHaveProperty(key);
  }
});

test("the error report names filled fields only, in a stable order", () => {
  const errors = {
    variableSymbol: "bad",
    recipientName: "required",
    iban: "bad",
  };
  expect(
    shownErrorFields(errors, data({ iban: "SK1", variableSymbol: "x" }))
  ).toBe("iban,variableSymbol");
  expect(shownErrorFields({}, data())).toBe("");
});

test("a link's format counts only when it is one of ours", () => {
  expect(requestedFormat("?format=epc&utm=x")).toBe("epc");
  expect(requestedFormat("?format=swift")).toBeNull();
  expect(requestedFormat("")).toBeNull();
});
