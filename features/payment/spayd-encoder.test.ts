/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { encodeSpaydQr } from "./spayd-encoder";
import { SpaydPayloadTooLargeError } from "./spayd-payload-error";

const CZ = "CZ6508000000192000145399";
const encode = (input: Omit<Parameters<typeof encodeSpaydQr>[0], "iban">) =>
  encodeSpaydQr({ iban: CZ, ...input });

test("a full payment", () => {
  expect(
    encodeSpaydQr({
      iban: "CZ65 0800 0000 1920 0014 5399",
      amount: 480.5,
      bic: "GIBACZPX",
      constantSymbol: "0308",
      currency: "CZK",
      dueDate: "2026-12-31",
      instantPayment: true,
      paymentNote: "Najem",
      recipientName: "Jan Novak",
      reference: "123",
      specificSymbol: "55",
      variableSymbol: "0012",
    })
  ).toBe(
    `SPD*1.0*ACC:${CZ}+GIBACZPX*AM:480.50*CC:CZK*RF:123*RN:Jan Novak*DT:20261231*PT:IP*MSG:Najem*X-VS:0012*X-SS:55*X-KS:0308`
  );
});

test("no amount is left out, an amount under one crown is written", () => {
  expect(encode({})).toBe(`SPD*1.0*ACC:${CZ}*CC:CZK`);
  expect(encode({ amount: 0 })).toBe(`SPD*1.0*ACC:${CZ}*CC:CZK`);
  expect(encode({ amount: 0.5 })).toContain("*AM:0.50*");
});

test("escapes the separators so a note cannot add fields", () => {
  expect(encode({ paymentNote: "100% *AM:1.00* a+b" })).toBe(
    `SPD*1.0*ACC:${CZ}*CC:CZK*MSG:100%25 %2AAM:1.00%2A a%2Bb`
  );
});

describe("text limits count the escaped value", () => {
  test("diacritics are escaped while they fit", () => {
    expect(encode({ recipientName: "Ján" })).toContain("*RN:J%C3%A1n");
  });

  test("and dropped when they do not", () => {
    // 27 letters, 9 with an accent: 72 characters escaped.
    expect(encode({ recipientName: "Přemysl Žížala Řehoř Ťuhýký" })).toContain(
      "*RN:Premysl Zizala Rehor Tuhyky"
    );
  });

  test("a text over the limit is cut", () => {
    expect(encode({ recipientName: "a".repeat(40) })).toEndWith(
      `*RN:${"a".repeat(35)}`
    );
    expect(encode({ paymentNote: "b".repeat(140) })).toEndWith(
      `*MSG:${"b".repeat(60)}`
    );
    // The cut never splits an escape: 34 letters, then "+" as three.
    expect(encode({ recipientName: `${"a".repeat(34)}+bc` })).toEndWith(
      `*RN:${"a".repeat(34)}`
    );
  });

  test("a short text that only its escapes make too long is refused", () => {
    expect(() => encode({ paymentNote: "Оплата за услуги" })).toThrow(
      SpaydPayloadTooLargeError
    );
  });

  test("a long name in Cyrillic is refused, not cut to a few letters", () => {
    expect(() => encode({ recipientName: "Иван".repeat(11) })).toThrow(
      SpaydPayloadTooLargeError
    );
  });
});

test("line breaks and broken characters do not reach the payload", () => {
  expect(encode({ paymentNote: "a\nb" })).toEndWith("*MSG:a b");
  expect(encode({ paymentNote: "a\uD83D" })).toEndWith("*MSG:a%EF%BF%BD");
});

test("a date that does not exist is left out, never moved", () => {
  expect(encode({ dueDate: "2026-02-31" })).not.toContain("DT:");
});
