import { describe, expect, test } from "bun:test";
import type { InvoiceDocument } from "./invoice-document";
import { invoiceDocument } from "./invoice-document";
import { INVOICE_LABELS } from "./labels";
import type { Customer, Invoice, Supplier } from "./types";

const SUPPLIER: Supplier = {
  bic: "",
  city: "040 01 Košice",
  country: "SK",
  dic: "1012345678",
  iban: "SK3112000000198742637541",
  ico: "12345678",
  name: "Ján Novák",
  register: "Živnostenský register OÚ Košice, č. 820-12345",
  street: "Hlavná 1",
  vatId: "",
  vatPayer: false,
};
const CZECH_SUPPLIER: Supplier = {
  ...SUPPLIER,
  city: "110 00 Praha 1",
  country: "CZ",
  iban: "CZ6508000000192000145399",
  register: "Zapsán v živnostenském rejstříku",
  street: "Hlavní 1",
};
const CUSTOMER: Customer = {
  city: "811 01 Bratislava",
  country: "SK",
  dic: "2023456789",
  ico: "87654321",
  kind: "business",
  name: "Vzorová firma s.r.o.",
  street: "Dlhá 12",
  vatId: "SK2023456789",
};

function invoice(change: Partial<Invoice> = {}): Invoice {
  return {
    bilingual: false,
    currency: "EUR",
    customer: CUSTOMER,
    deliveryDate: "",
    dueDays: 14,
    issueDate: "2026-12-11",
    items: [
      {
        description: "Tvorba webovej stránky",
        id: "a",
        quantity: 1.5,
        unit: "hod",
        unitPrice: 800,
      },
      {
        description: "Doména",
        id: "b",
        quantity: 2,
        unit: "",
        unitPrice: 19.99,
      },
    ],
    number: "2026-0013",
    supplier: SUPPLIER,
    vsOverride: "",
    ...change,
  };
}

/** Amounts and countries use no-break spaces; the tests are readable without them. */
const plain = (value: string) => value.replaceAll("\u00A0", " ");
const rows = (list: InvoiceDocument["dates"]) =>
  list.map(({ label, value }) => `${label}: ${plain(value)}`);

describe("a Slovak invoice", () => {
  const doc = invoiceDocument(invoice(), "bysquare");

  test("title, dates and the note of a non-payer are in Slovak", () => {
    expect(doc.language).toBe("sk");
    expect(doc.title).toBe("Faktúra 2026-0013");
    expect(rows(doc.dates)).toEqual([
      "Dátum vystavenia: 11. 12. 2026",
      "Dátum dodania: 11. 12. 2026",
      "Dátum splatnosti: 25. 12. 2026",
    ]);
    expect(doc.notes).toEqual(["Dodávateľ nie je platiteľ DPH."]);
  });

  test("items and the total", () => {
    // 1.5 x 800 = 1200.00 and 2 x 19.99 = 39.98.
    expect(
      doc.items.map((item) =>
        [item.quantity, item.unitPrice, item.total].map(plain)
      )
    ).toEqual([
      ["1,5 hod", "800,00 EUR", "1 200,00 EUR"],
      ["2", "19,99 EUR", "39,98 EUR"],
    ]);
    expect(rows([doc.total])).toEqual(["Na úhradu: 1 239,98 EUR"]);
  });

  test("both parties with their ids, the supplier with its register entry", () => {
    expect(doc.supplier).toEqual({
      heading: "Dodávateľ",
      lines: [
        "Hlavná 1",
        "040 01 Košice",
        "IČO 12345678 · DIČ 1012345678",
        "Živnostenský register OÚ Košice, č. 820-12345",
      ],
      name: "Ján Novák",
    });
    expect(doc.customer.lines).toEqual([
      "Dlhá 12",
      "811 01 Bratislava",
      "IČO 87654321 · DIČ 2023456789 · IČ DPH SK2023456789",
    ]);
  });

  test("the payment pays to the supplier with the number as VS", () => {
    expect(rows(doc.payment)).toEqual([
      "Spôsob úhrady: Prevodom na účet",
      "IBAN: SK31 1200 0000 1987 4263 7541",
      "Variabilný symbol: 20260013",
    ]);
  });

  test("the file name is plain ASCII", () => {
    expect(doc.fileName).toBe("Faktura-2026-0013.pdf");
    const slashes = invoiceDocument(invoice({ number: "FV 13/2026" }), "epc");
    expect(slashes.fileName).toBe("Faktura-FV-13-2026.pdf");
    const unnumbered = invoiceDocument(invoice({ number: " " }), "epc");
    expect(unnumbered.fileName).toBe("Faktura-draft.pdf");
  });
});

test("a Czech invoice has Czech labels and crowns", () => {
  const doc = invoiceDocument(
    invoice({
      currency: "CZK",
      customer: { ...CUSTOMER, country: "CZ", vatId: "CZ87654321" },
      supplier: CZECH_SUPPLIER,
    }),
    "spayd"
  );
  expect(doc.language).toBe("cs");
  expect(doc.title).toBe("Faktura 2026-0013");
  expect(rows([doc.total])).toEqual(["K úhradě: 1 239,98 Kč"]);
  expect(doc.notes).toEqual(["Dodavatel není plátcem DPH."]);
  expect(doc.supplier.heading).toBe("Dodavatel");
  // In Czechia the VAT id is called DIČ, and there is no separate tax number.
  expect(doc.customer.lines.at(-1)).toBe("IČO 87654321 · DIČ CZ87654321");
});

describe("a bilingual invoice", () => {
  const doc = invoiceDocument(invoice({ bilingual: true }), "bysquare");

  test("carries the English label next to the Slovak one", () => {
    expect(doc.title).toBe("Faktúra / Invoice 2026-0013");
    expect(doc.total.label).toBe("Na úhradu / Total due");
    expect(doc.supplier.heading).toBe("Dodávateľ / Supplier");
    expect(doc.notes).toEqual([
      "Dodávateľ nie je platiteľ DPH. / The supplier is not registered for VAT.",
    ]);
  });

  test("does not repeat a label that is the same in both", () => {
    expect(doc.payment.map(({ label }) => label)).toContain("IBAN");
  });

  test("keeps the short file name", () => {
    expect(doc.fileName).toBe("Faktura-2026-0013.pdf");
  });
});

describe("a customer in another EU country", () => {
  const doc = invoiceDocument(
    invoice({
      customer: { ...CUSTOMER, country: "DE", vatId: "DE123456789" },
      supplier: { ...SUPPLIER, bic: "TATRSKBX", vatId: "SK1012345678" },
    }),
    "epc"
  );

  test("reverse charge in place of the non-payer note", () => {
    expect(doc.notes).toEqual(["Prenesenie daňovej povinnosti"]);
  });

  test("both countries are printed, and only the ids that country has", () => {
    expect(doc.supplier.lines[1]).toBe("040 01 Košice, Slovensko");
    expect(doc.customer.lines).toEqual([
      "Dlhá 12",
      "811 01 Bratislava, Nemecko",
      "IČ DPH DE123456789",
    ]);
  });

  test("EPC has a reference and the BIC, and no variable symbol", () => {
    expect(rows(doc.payment).slice(2)).toEqual([
      "BIC: TATRSKBX",
      "Referencia: 2026-0013",
    ]);
  });
});

test("a private person is printed without the ids a firm left behind", () => {
  const doc = invoiceDocument(
    invoice({ customer: { ...CUSTOMER, kind: "person" } }),
    "bysquare"
  );
  expect(doc.customer.lines).toEqual(["Dlhá 12", "811 01 Bratislava"]);
});

test("the delivery date is its own when it differs from the issue date", () => {
  const doc = invoiceDocument(
    invoice({ deliveryDate: "2026-11-30", dueDays: 30 }),
    "bysquare"
  );
  expect(rows(doc.dates)).toEqual([
    "Dátum vystavenia: 11. 12. 2026",
    "Dátum dodania: 30. 11. 2026",
    "Dátum splatnosti: 10. 1. 2027",
  ]);
});

test("every label is filled in in all three languages", () => {
  const keys = Object.keys(INVOICE_LABELS.sk).sort();
  for (const labels of Object.values(INVOICE_LABELS)) {
    expect(Object.keys(labels).sort()).toEqual(keys);
    expect(Object.values(labels).every((label) => label.trim())).toBe(true);
  }
});
