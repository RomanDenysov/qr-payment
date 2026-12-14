import { describe, expect, test } from "bun:test";
import {
  emptySupplier,
  formatForPayer,
  invoicePayment,
  invoiceProblems,
  invoiceTotal,
  invoiceVs,
  isCrossBorder,
  lineTotal,
  newInvoice,
  newItem,
  nextInvoiceNumber,
  vatBlock,
} from "./invoice";
import type { Invoice } from "./types";

const SUPPLIER = {
  ...emptySupplier("SK"),
  city: "040 01 Košice",
  iban: "SK3112000000198742637541",
  ico: "12345678",
  name: "Webstudio s.r.o.",
  register: "OR Mestského súdu Košice, odd. Sro, vl. č. 12345/V",
  street: "Hlavná 12",
  vatPayer: false,
};

function invoice(change: Partial<Invoice> = {}): Invoice {
  const base = newInvoice({
    lastNumber: "2026-0012",
    supplier: SUPPLIER,
    today: "2026-12-11",
  });
  return {
    ...base,
    customer: {
      ...base.customer,
      city: "911 01 Trenčín",
      name: "Kaviareň Pod Hradom s.r.o.",
      street: "Námestie 4",
    },
    items: [
      {
        description: "Logo",
        id: "a",
        quantity: 1,
        unit: "",
        unitPrice: 800,
      },
      {
        description: "Vizitky",
        id: "b",
        quantity: 2,
        unit: "ks",
        unitPrice: 220,
      },
    ],
    ...change,
  };
}

describe("nextInvoiceNumber", () => {
  test("counts up the trailing digits and keeps their width", () => {
    expect(nextInvoiceNumber("2026-0013", "2026-12-14")).toBe("2026-0014");
    expect(nextInvoiceNumber("FA9", "2026-12-14")).toBe("FA10");
    expect(nextInvoiceNumber("2026/099", "2026-12-14")).toBe("2026/100");
  });

  test("starts a new year at one", () => {
    expect(nextInvoiceNumber("2026-0013", "2027-01-02")).toBe("2027-0001");
    expect(nextInvoiceNumber("20260013", "2027-01-02")).toBe("20270001");
    expect(nextInvoiceNumber("FA-2026-13", "2027-01-02")).toBe("FA-2027-01");
    expect(nextInvoiceNumber("20201", "2026-01-02")).toBe("20202");
  });

  test("a year at the end stays the year", () => {
    expect(nextInvoiceNumber("13/2026", "2026-12-14")).toBe("14/2026");
    expect(nextInvoiceNumber("FV-013-2026", "2026-12-14")).toBe("FV-014-2026");
    expect(nextInvoiceNumber("13/2026", "2027-01-02")).toBe("01/2027");
  });

  test("a counter that looks like a year stays a counter after a leading year", () => {
    expect(nextInvoiceNumber("2026-2023", "2026-12-14")).toBe("2026-2024");
    expect(nextInvoiceNumber("2026-2001", "2026-12-14")).toBe("2026-2002");
    expect(nextInvoiceNumber("FA-2026-2030", "2026-12-14")).toBe(
      "FA-2026-2031"
    );
    expect(
      nextInvoiceNumber("2026-2001", "2026-12-14", new Set(["2026-2002"]))
    ).toBe("2026-2003");
  });

  test("without an earlier invoice, or one with no digits", () => {
    expect(nextInvoiceNumber(undefined, "2026-12-14")).toBe("2026-0001");
    expect(nextInvoiceNumber("faktúra", "2026-12-14")).toBe("2026-0001");
  });
});

describe("invoice payment", () => {
  test("amount from the items, VS from the number, account from the supplier", () => {
    const payment = invoicePayment(invoice(), "bysquare");
    expect(payment.amount).toBe(1240);
    expect(payment.variableSymbol).toBe("20260013");
    expect(payment.iban).toBe(SUPPLIER.iban);
    expect(payment.recipientName).toBe("Webstudio s.r.o.");
    expect(payment.paymentNote).toBe("Faktúra 2026-0013");
    expect(payment.paymentDueDate).toBe("2026-12-25");
  });

  test("totals are exact in cents", () => {
    const items = [0.1, 0.2].map((unitPrice, index) => ({
      description: "x",
      id: String(index),
      quantity: 3,
      unit: "",
      unitPrice,
    }));
    expect(invoiceTotal(items)).toBe(0.9);
    expect(lineTotal({ ...newItem(), quantity: 0.5, unitPrice: 2.01 })).toBe(
      1.01
    );
  });

  test("a typed VS wins; a long number keeps its last 10 digits", () => {
    expect(invoiceVs(invoice({ vsOverride: "77" }))).toBe("77");
    expect(invoiceVs(invoice({ number: "FA-2026-12-000123" }))).toBe(
      "2612000123"
    );
  });

  test("EPC: no VS or due date, the number goes into the reference", () => {
    const payment = invoicePayment(invoice(), "epc");
    expect(payment.variableSymbol).toBe("");
    expect(payment.paymentDueDate).toBe("");
    expect(payment.paymentNote).toBe("Faktúra 2026-0013");
    expect(payment.currency).toBe("EUR");
  });

  test("SPAYD cuts the name to 35 characters", () => {
    const long = { ...SUPPLIER, name: "A".repeat(50) };
    expect(
      invoicePayment(invoice({ supplier: long }), "spayd").recipientName
    ).toHaveLength(35);
  });
});

describe("format follows the payer", () => {
  test("Slovak firm, Czech firm, firm elsewhere in the EU", () => {
    const sk = invoice();
    expect(formatForPayer(sk)).toBe("bysquare");
    expect(
      formatForPayer(invoice({ customer: { ...sk.customer, country: "CZ" } }))
    ).toBe("spayd");
    expect(
      formatForPayer(invoice({ customer: { ...sk.customer, country: "DE" } }))
    ).toBe("epc");
  });

  test("a private person pays in the supplier's country", () => {
    const czSupplier = { ...SUPPLIER, country: "CZ" as const };
    const person = invoice({
      customer: { ...invoice().customer, country: "DE", kind: "person" },
      supplier: czSupplier,
    });
    expect(formatForPayer(person)).toBe("spayd");
    expect(isCrossBorder(person)).toBe(false);
  });
});

describe("what blocks the PDF", () => {
  test("a complete non-payer invoice has no problems", () => {
    expect(invoiceProblems(invoice())).toEqual([]);
  });

  test("the register entry and the VAT answer are required", () => {
    const supplier = { ...SUPPLIER, register: "", vatPayer: null };
    expect(invoiceProblems(invoice({ supplier }))).toEqual([
      "supplierRegister",
      "vatPayer",
    ]);
  });

  test("a firm abroad needs both VAT IDs", () => {
    const abroad = invoice({
      customer: { ...invoice().customer, country: "DE" },
    });
    expect(invoiceProblems(abroad)).toEqual(["supplierVatId", "customerVatId"]);
  });

  test("an item without a description, or a total of zero", () => {
    const blank = {
      description: "",
      id: "c",
      quantity: 1,
      unit: "",
      unitPrice: 5,
    };
    expect(invoiceProblems(invoice({ items: [blank] }))).toEqual(["items"]);
    const free = { ...blank, description: "Zadarmo", unitPrice: 0 };
    expect(invoiceProblems(invoice({ items: [free] }))).toEqual(["total"]);
  });

  test("a VAT payer gets no PDF; to a Slovak firm from 2027 it is an e-invoice", () => {
    const payer = { ...SUPPLIER, vatPayer: true };
    expect(vatBlock(invoice({ supplier: payer }))).toBe("vatPayer");
    expect(
      vatBlock(invoice({ issueDate: "2027-01-04", supplier: payer }))
    ).toBe("einvoice");
    expect(
      vatBlock(
        invoice({
          customer: { ...invoice().customer, kind: "person" },
          issueDate: "2027-01-04",
          supplier: payer,
        })
      )
    ).toBe("vatPayer");
    expect(vatBlock(invoice())).toBeNull();
  });
});
