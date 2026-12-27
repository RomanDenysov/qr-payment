import { describe, expect, test } from "bun:test";
import type { PaymentRecord } from "@/features/payment/schema";
import {
  customerChoice,
  customerFor,
  foreignCountries,
  numberTakenBy,
  supplierComplete,
  supplierIds,
} from "./form-rules";
import { emptyCustomer, emptySupplier, newInvoice } from "./invoice";
import type { Customer, Supplier } from "./types";

const supplier: Supplier = {
  ...emptySupplier("SK"),
  city: "040 01 Košice",
  iban: "SK3112000000198742637541",
  ico: "12345678",
  name: "Webstudio",
  register: "Živnostenský register",
  street: "Hlavná 1",
};

function invoice(number: string, customer: string) {
  return {
    ...newInvoice({ lastNumber: undefined, supplier, today: "2026-12-11" }),
    customer: { ...emptyCustomer("SK"), name: customer },
    number,
  };
}

describe("who the customer is", () => {
  test("a choice gives a customer that reads back as that choice", () => {
    const start = emptyCustomer("SK");
    for (const choice of ["SK", "CZ", "EU", "person"] as const) {
      const next: Customer = { ...start, ...customerFor(choice, start) };
      expect(customerChoice(next)).toBe(choice);
    }
  });

  test("a person turned into a business abroad keeps the country picked before", () => {
    const person: Customer = { ...emptyCustomer("AT"), kind: "person" };
    expect(customerFor("EU", person).country).toBe("AT");
    expect(customerFor("EU", emptyCustomer("CZ")).country).toBe("DE");
    // A person has no country of their own to change.
    expect(customerFor("person", person)).toEqual({ kind: "person" });
  });

  test("countries abroad go by their name in the page's language", () => {
    const names = foreignCountries("sk").map(({ name }) => name);
    expect(names).toHaveLength(25);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "sk")));
    expect(names).toContain("Nemecko");
    expect(names).not.toContain("Česko");
    expect(foreignCountries("en")[0]?.name).toBe("Austria");
  });
});

describe("the supplier", () => {
  test("is complete with the details the law asks for, blanks do not count", () => {
    expect(supplierComplete(supplier)).toBe(true);
    expect(supplierComplete({ ...supplier, register: " " })).toBe(false);
  });

  test("has numbers named as in their country", () => {
    expect(
      supplierIds({ ...supplier, dic: "2023456789", vatId: "SK2023456789" })
    ).toEqual(["IČO 12345678", "DIČ 2023456789", "IČ DPH SK2023456789"]);
    expect(
      supplierIds({
        ...supplier,
        country: "CZ",
        dic: "left over",
        vatId: "CZ12345678",
      })
    ).toEqual(["IČO 12345678", "DIČ CZ12345678"]);
    expect(supplierIds(emptySupplier("SK"))).toEqual([]);
  });
});

describe("an invoice number already issued", () => {
  const history = [{ invoice: invoice("2026-0013", "Kaviareň") }];
  const takenBy = (number: string, customer: string) =>
    numberTakenBy(history as PaymentRecord[], invoice(number, customer));

  test("is said when it belongs to another customer", () => {
    expect(takenBy(" 2026-0013 ", "Pekáreň")).toBe("Kaviareň");
  });

  test("is fine for the same customer and for a new number", () => {
    expect(takenBy("2026-0013", "Kaviareň ")).toBeNull();
    expect(takenBy("2026-0014", "Pekáreň")).toBeNull();
    expect(takenBy("", "Pekáreň")).toBeNull();
  });
});
