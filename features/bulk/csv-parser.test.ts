/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { createPaymentFormSchema } from "@/features/payment/schema";
import { SAMPLE_CSV } from "./components/sample-csv";
import { CsvValidationError, parseCsv } from "./csv-parser";

const t = (key: string) => key;
const schema = createPaymentFormSchema(t);
const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";

const parse = (csv: BlobPart) => parseCsv(new Blob([csv]), schema, t);

async function parseOne(csv: BlobPart) {
  const [first] = await parse(csv);
  return first;
}

describe("the shipped samples are valid", () => {
  test("PAY by square", async () => {
    const rows = await parse(SAMPLE_CSV.bysquare);
    expect(rows.map((r) => [r.errors, r.row.format])).toEqual([
      [[], "bysquare"],
      [[], "bysquare"],
    ]);
    expect(rows[1].row).toMatchObject({
      amount: 100,
      constantSymbol: "0308",
      currency: "EUR",
      recipientName: "Eva Horváthová",
      rowNumber: 2,
    });
  });

  test("EPC is in euro without saying so", async () => {
    const rows = await parse(SAMPLE_CSV.epc);
    expect(rows.map((r) => [r.errors, r.row.format, r.row.currency])).toEqual([
      [[], "epc", "EUR"],
      [[], "epc", "EUR"],
    ]);
    expect(rows[0].row).toMatchObject({ amount: 25.5, bic: "TATRSKBX" });
  });

  test("SPAYD", async () => {
    const rows = await parse(SAMPLE_CSV.spayd);
    expect(rows.map((r) => [r.errors, r.row.format, r.row.currency])).toEqual([
      [[], "spayd", "CZK"],
      [[], "spayd", "CZK"],
    ]);
    expect(rows[0].row.amount).toBe(480.5);
  });
});

describe("files from a spreadsheet", () => {
  test("semicolons, decimal commas, a byte order mark, other header case", async () => {
    const { errors, row } = await parseOne(
      `\uFEFFIBAN;Amount;Variable Symbol;RecipientName;paymentnote\r\n${SK};1 250,50;0012;Ján Novák;a, b, c\r\n;;;;\r\n`
    );
    expect(errors).toEqual([]);
    expect(row).toMatchObject({
      amount: 1250.5,
      iban: SK,
      paymentNote: "a, b, c",
      recipientName: "Ján Novák",
      variableSymbol: "0012",
    });
  });

  test("the code page of Central European Excel", async () => {
    const start = `iban;amount;recipientName\n${SK};5;`;
    const { row } = await parseOne(
      // "Žák" in windows-1250
      new Uint8Array([...new TextEncoder().encode(start), 0x8e, 0xe1, 0x6b])
    );
    expect(row.recipientName).toBe("Žák");
  });
});

describe("amounts", () => {
  const amountRow = (amount: string) =>
    parseOne(`iban;amount;recipientName\n${SK};${amount};Jan`);

  test("empty means none, anything unclear is an error", async () => {
    expect(await amountRow("")).toMatchObject({
      errors: [],
      row: { amount: 0 },
    });
    expect((await amountRow("1.234")).errors).toEqual(["amountAmbiguous"]);
    expect((await amountRow("abc")).errors).toEqual(["amountUnreadable"]);
    expect((await amountRow("1,005")).errors).toEqual(["amountAmbiguous"]);
    expect((await amountRow("0,005")).errors).toEqual(["amountDecimals"]);
    expect((await amountRow("0")).errors).toEqual(["amountMin"]);
    expect(await amountRow("-5")).toMatchObject({
      errors: ["amountMin"],
      rawAmount: "-5",
      valid: false,
    });
  });

  test("an unquoted decimal comma in a comma file does not shift into a wrong amount", async () => {
    const { errors } = await parseOne(
      `iban,amount,variableSymbol,recipientName\n${SK},1,50,123,Jan`
    );
    expect(errors).toContain("csvExtraColumns");
    // The row also lacks its last cell, so it is no longer than the header.
    const short = await parseOne(
      `iban,amount,variableSymbol,recipientName,paymentNote\n${SK},25,50,Jan`
    );
    expect(short.errors).toContain("csvExtraColumns");
  });

  test("a row that only leaves out its last cells is fine", async () => {
    const { errors } = await parseOne(
      `iban,amount,recipientName,paymentNote\n${SK},25,Jan`
    );
    expect(errors).toEqual([]);
    const quoted = await parseOne(
      `iban,amount,variableSymbol,recipientName\n${SK},"1,50",123,Jan`
    );
    expect(quoted).toMatchObject({ errors: [], row: { amount: 1.5 } });
  });
});

describe("currency", () => {
  const currencyRow = (amount: string, currency: string) =>
    parseOne(`iban;amount;currency\n${CZ};${amount};${currency}`);

  test("SPAYD without one is in crowns, as in the form", async () => {
    expect((await currencyRow("5", "")).row.currency).toBe("CZK");
    expect((await currencyRow("5", "eur")).row.currency).toBe("EUR");
  });

  test("an unknown or contradicting one is an error", async () => {
    expect((await currencyRow("5", "USD")).errors).toEqual([
      "currencyUnsupported",
    ]);
    expect((await currencyRow("5 €", "CZK")).errors).toEqual([
      "amountCurrencyMismatch",
    ]);
  });

  test("the one next to the amount counts", async () => {
    const { row } = await parseOne(
      `iban;amount;recipientName\n${SK};100 Kč;Jan`
    );
    expect(row).toMatchObject({ amount: 100, currency: "CZK" });
    const epc = await parseOne(
      `iban;amount;recipientName;bic\n${SK};100 Kč;Jan;`
    );
    expect(epc.errors).toEqual(["epcEurOnly"]);
  });
});

describe("the format of a file with a BIC", () => {
  const header = "iban;amount;currency;bic;variableSymbol;recipientName";

  test("crowns only: SPAYD", async () => {
    const { errors, row } = await parseOne(
      `${header}\n${CZ};5;CZK;GIBACZPX;;Jan`
    );
    expect(errors).toEqual([]);
    expect(row).toMatchObject({ bic: "GIBACZPX", format: "spayd" });
  });

  test("euro: EPC, and a row in crowns is an error", async () => {
    const rows = await parse(
      `${header}\n${SK};5;EUR;TATRSKBX;;Jan\n${CZ};5;CZK;GIBACZPX;;Jan`
    );
    expect(rows.map((r) => [r.row.format, r.errors])).toEqual([
      ["epc", []],
      ["epc", ["epcEurOnly"]],
    ]);
  });

  test("symbols are never dropped by EPC", async () => {
    const both = await parseOne(`${header}\n${SK};5;EUR;TATRSKBX;12;Jan`);
    expect(both.row).toMatchObject({ format: "spayd", variableSymbol: "12" });
    const noCurrency = await parseOne(
      `iban;amount;bic;variableSymbol;recipientName\n${SK};5;TATRSKBX;12;Jan`
    );
    expect(noCurrency.row).toMatchObject({
      format: "bysquare",
      variableSymbol: "12",
    });
  });
});

describe("files that cannot be used", () => {
  const code = async (csv: string) => {
    const error = await parse(csv).catch((e: unknown) => e);
    return error instanceof CsvValidationError ? error.code : null;
  };

  test("empty, too long, broken quotes", async () => {
    expect(await code("")).toBe("empty");
    expect(await code("iban,amount\n")).toBe("empty");
    expect(await code(`iban,amount\n${`${SK},1\n`.repeat(101)}`)).toBe(
      "tooManyRows"
    );
    expect(await code(`iban,amount\n${SK},"1\n${SK},2\n`)).toBe("readError");
  });
});
