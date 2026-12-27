/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { decodePayload } from "@/features/reader/decode-payload";
import { encodeEpcQr } from "./epc-encoder";
import { EpcPayloadTooLargeError } from "./epc-payload-error";
import { EpcTextError } from "./epc-text-error";

const DE = "DE89370400440532013000";

describe("line layout of EPC069-12", () => {
  test("a full payment", () => {
    expect(
      encodeEpcQr({
        iban: "DE89 3704 0044 0532 0130 00",
        amount: 99.9,
        beneficiaryName: "Jürgen Müller",
        bic: "COBADEFFXXX",
        purposeCode: "gdds",
        remittanceText: "Rechnung č. 42",
      })
    ).toBe(
      [
        "BCD",
        "002",
        "1",
        "SCT",
        "COBADEFFXXX",
        "Juergen Mueller",
        DE,
        "EUR99.90",
        "GDDS",
        "",
        "Rechnung c. 42",
      ].join("\n")
    );
  });

  test("ends at the last filled line", () => {
    expect(encodeEpcQr({ iban: DE, amount: 5, beneficiaryName: "Max" })).toBe(
      `BCD\n002\n1\nSCT\n\nMax\n${DE}\nEUR5.00`
    );
    expect(encodeEpcQr({ iban: DE, beneficiaryName: "Max" })).toBe(
      `BCD\n002\n1\nSCT\n\nMax\n${DE}`
    );
  });
});

test("the reader takes the payload with and without the trailing lines", () => {
  const short = encodeEpcQr({ iban: DE, amount: 5, beneficiaryName: "Max" });
  const expected = {
    ok: true,
    warnings: [],
    payment: { amount: 5, iban: DE, recipientName: "Max" },
  };
  expect(decodePayload(short)).toMatchObject(expected);
  expect(decodePayload(`${short}\n\n\n\n`)).toMatchObject(expected);
});

test("refuses a name that would leave the mandatory line empty", () => {
  for (const beneficiaryName of ["", "  ", "Иван Петров"]) {
    expect(() => encodeEpcQr({ iban: DE, beneficiaryName })).toThrow(
      EpcTextError
    );
  }
});

test("refuses texts over their limit once written in ASCII", () => {
  const encode = (beneficiaryName: string, remittanceText?: string) => () =>
    encodeEpcQr({ iban: DE, beneficiaryName, remittanceText });
  expect(encode("ä".repeat(35))).not.toThrow();
  expect(encode("ä".repeat(36))).toThrow(EpcTextError);
  expect(encode("Max", "ö".repeat(71))).toThrow(EpcTextError);
});

test("the longest valid payment stays under 331 bytes", () => {
  const payload = encodeEpcQr({
    iban: "MT84MALT011000012345MTLCAST001S",
    amount: 999_999_999.99,
    beneficiaryName: "x".repeat(70),
    bic: "MALTMTMTXXX",
    purposeCode: "GDDS",
    remittanceText: "y".repeat(140),
  });
  expect(payload.length).toBeLessThanOrEqual(331);
  expect(new EpcPayloadTooLargeError(332).message).toContain("332");
});
