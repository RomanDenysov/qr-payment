/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { CurrencyCode, decode, PaymentOptions } from "bysquare/pay";
import { InvalidAmountError } from "./invalid-amount-error";
import { buildQrPayload } from "./qr-payload";

const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";
const DE = "DE89370400440532013000";

describe("PAY by square, read back with the library", () => {
  test("carries every field", () => {
    const { payload, errorCorrectionLevel } = buildQrPayload(
      {
        iban: SK,
        amount: 25.5,
        bic: " tatrskbx ",
        constantSymbol: "0308",
        invoiceId: "F2026001",
        paymentDueDate: "2026-12-31",
        paymentNote: "Platba za faktúru",
        recipientName: "Ján Novák",
        specificSymbol: "55",
        variableSymbol: "0012",
      },
      SK
    );
    expect(errorCorrectionLevel).toBe("H");
    const model = decode(payload);
    expect(model.invoiceId).toBe("F2026001");
    expect(model.payments).toHaveLength(1);
    expect(model.payments[0]).toMatchObject({
      type: PaymentOptions.PaymentOrder,
      amount: 25.5,
      bankAccounts: [{ bic: "TATRSKBX", iban: SK }],
      beneficiary: { name: "Jan Novak" },
      constantSymbol: "0308",
      currencyCode: "EUR",
      paymentDueDate: "20261231",
      paymentNote: "Platba za fakturu",
      specificSymbol: "55",
      variableSymbol: "0012",
    });
  });

  test("keeps crowns", () => {
    const { payload } = buildQrPayload(
      { iban: SK, amount: 100 },
      SK,
      CurrencyCode.CZK
    );
    expect(decode(payload).payments[0].currencyCode).toBe("CZK");
  });

  test("no amount stays no amount", () => {
    for (const amount of [undefined, 0]) {
      const { payload } = buildQrPayload({ iban: SK, amount }, SK);
      expect(decode(payload).payments[0].amount).toBeUndefined();
    }
  });
});

describe("every format encodes the same cents", () => {
  const encoded = (amount: number) => {
    const name = { amount, recipientName: "Max" };
    return {
      bysquare: decode(
        buildQrPayload({ ...name, format: "bysquare", iban: SK }, SK).payload
      ).payments[0].amount,
      epc: buildQrPayload(
        { ...name, format: "epc", iban: DE },
        DE
      ).payload.split("\n")[7],
      spayd: buildQrPayload(
        { ...name, format: "spayd", iban: CZ },
        CZ,
        CurrencyCode.CZK
      )
        .payload.split("*")
        .find((part) => part.startsWith("AM:")),
    };
  };

  test("rounded half up", () => {
    expect(encoded(1.005)).toEqual({
      bysquare: 1.01,
      epc: "EUR1.01",
      spayd: "AM:1.01",
    });
    expect(encoded(0.1 + 0.2)).toEqual({
      bysquare: 0.3,
      epc: "EUR0.30",
      spayd: "AM:0.30",
    });
  });

  test("an amount no payment can have is refused", () => {
    for (const amount of [0.004, -5, Number.NaN, 1_000_000_000]) {
      for (const format of ["bysquare", "epc", "spayd"] as const) {
        expect(() =>
          buildQrPayload({ amount, format, iban: DE, recipientName: "M" }, DE)
        ).toThrow(InvalidAmountError);
      }
    }
  });
});

test("SPAYD and EPC carry the BIC in upper case", () => {
  const bic = " gibaczpx";
  expect(
    buildQrPayload({ bic, format: "spayd", iban: CZ }, CZ, CurrencyCode.CZK)
      .payload
  ).toBe(`SPD*1.0*ACC:${CZ}+GIBACZPX*CC:CZK`);
  expect(
    buildQrPayload(
      { bic, format: "epc", iban: DE, recipientName: "Max" },
      DE
    ).payload.split("\n")[4]
  ).toBe("GIBACZPX");
});
