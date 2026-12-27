import { describe, expect, test } from "bun:test";
import { emptySupplier, newInvoice } from "@/features/invoice/invoice";
import { sampleInvoice } from "@/features/invoice/sample";
import { EMPTY_PAYMENT } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import type { HistoryFilter } from "./history-list";
import {
  filterHistory,
  ordered,
  printable,
  withSelected,
} from "./history-list";

const invoice = {
  ...newInvoice({
    lastNumber: undefined,
    supplier: emptySupplier("SK"),
    today: "2026-12-11",
  }),
  number: "2026-0013",
};
invoice.customer.name = "Kaviareň Pod Lipou";

function entry(id: string, extra: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    ...EMPTY_PAYMENT,
    createdAt: `2026-12-0${id}T10:00:00.000Z`,
    iban: "SK3112000000198742637541",
    id,
    ...extra,
  };
}

const history = [
  entry("1", { name: "Nájom", recipientName: "Ján Novák" }),
  entry("2", {
    format: "spayd",
    paymentNote: "Za obed",
    variableSymbol: "900",
  }),
  entry("3", { invoice }),
  // An entry from a release before formats.
  entry("4", { format: undefined }),
];

const ids = (entries: PaymentRecord[]) => entries.map(({ id }) => id);
const shown = (filter: Partial<HistoryFilter>) =>
  ids(
    filterHistory(history, { format: "all", kind: "all", query: "", ...filter })
  );

test("pinned entries come first, then the newest, and history keeps its order", () => {
  expect(ids(ordered(history))).toEqual(["1", "4", "3", "2"]);
  expect(ids(history)).toEqual(["1", "2", "3", "4"]);
});

describe("filterHistory", () => {
  test("searches names, notes, symbols and invoices, whatever the case and spaces", () => {
    expect(shown({ query: "  NOVÁK " })).toEqual(["1"]);
    expect(shown({ query: "nájom" })).toEqual(["1"]);
    expect(shown({ query: "zaobed" })).toEqual(["2"]);
    expect(shown({ query: "900" })).toEqual(["2"]);
    expect(shown({ query: "2026-0013" })).toEqual(["3"]);
    expect(shown({ query: "pod lipou" })).toEqual(["3"]);
    expect(shown({ query: "SK31 1200 0000" })).toEqual(["1", "4", "3", "2"]);
    expect(shown({ query: "nothing" })).toEqual([]);
  });

  test("filters by format and kind; an entry without a format is PAY by square", () => {
    expect(shown({ format: "bysquare" })).toEqual(["1", "4", "3"]);
    expect(shown({ format: "spayd" })).toEqual(["2"]);
    expect(shown({ kind: "invoice" })).toEqual(["3"]);
    expect(shown({ kind: "qr" })).toEqual(["1", "4", "2"]);
    expect(shown({ format: "spayd", kind: "invoice" })).toEqual([]);
  });
});

test("ticking an entry leaves the selection it came from alone", () => {
  const selected = new Set(["1"]);
  expect([...withSelected(selected, "2", true)]).toEqual(["1", "2"]);
  expect([...withSelected(selected, "1", false)]).toEqual([]);
  expect([...selected]).toEqual(["1"]);
});

test("only a complete invoice of a non-payer prints again", () => {
  const complete = sampleInvoice("SK").invoice;
  expect(printable(complete)).toBe(true);
  expect(printable(invoice)).toBe(false);
  expect(
    printable({
      ...complete,
      supplier: { ...complete.supplier, vatPayer: true },
    })
  ).toBe(false);
});
