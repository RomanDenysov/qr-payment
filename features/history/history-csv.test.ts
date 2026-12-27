import { expect, test } from "bun:test";
import Papa from "papaparse";
import { emptySupplier, newInvoice } from "@/features/invoice/invoice";
import { EMPTY_PAYMENT } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import { toHistoryCsv } from "./history-csv";

function entry(extra: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    ...EMPTY_PAYMENT,
    createdAt: "2026-12-01T10:00:00.000Z",
    iban: "SK3112000000198742637541",
    id: "1",
    ...extra,
  };
}

async function rows(entries: PaymentRecord[]) {
  const csv = await toHistoryCsv(entries);
  return Papa.parse<Record<string, string>>(csv, { header: true }).data;
}

test("a payment is one row, also with a separator, quotes and a line break in its note", async () => {
  const paymentNote = 'Obed, "U Jána"\npiatok';
  const [row, ...rest] = await rows([
    entry({
      amount: 12.5,
      paymentNote,
      recipientName: "Ján Novák",
      variableSymbol: "0042",
    }),
  ]);
  expect(rest).toEqual([]);
  expect(row).toMatchObject({
    amount: "12.5",
    currency: "EUR",
    customer: "",
    format: "bysquare",
    iban: "SK3112000000198742637541",
    invoiceNumber: "",
    paymentNote,
    recipientName: "Ján Novák",
    // Leading zeros belong to the symbol.
    variableSymbol: "0042",
  });
  // The entry's id is ours, not the user's.
  expect(row).not.toHaveProperty("id");
});

test("text a spreadsheet would run as a formula is escaped", async () => {
  const [row] = await rows([
    entry({ paymentNote: "-10 %", recipientName: '=HYPERLINK("x")' }),
  ]);
  expect(row).toMatchObject({
    paymentNote: "'-10 %",
    recipientName: `'=HYPERLINK("x")`,
  });
});

test("an invoice adds its number and customer", async () => {
  const invoice = newInvoice({
    lastNumber: undefined,
    supplier: emptySupplier("SK"),
    today: "2026-12-11",
  });
  invoice.number = "2026-0013";
  invoice.customer.name = "Kaviareň";
  const [row] = await rows([entry({ invoice })]);
  expect(row).toMatchObject({
    customer: "Kaviareň",
    invoiceNumber: "2026-0013",
  });
});

test("an entry from an older release gets the defaults of its time", async () => {
  const [row] = await rows([entry({ currency: undefined, format: undefined })]);
  expect(row).toMatchObject({ currency: "EUR", format: "bysquare" });
});
