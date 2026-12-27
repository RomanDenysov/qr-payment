import type { PaymentRecord } from "@/features/payment/schema";
import { findIssuedInvoice } from "@/features/payment/store";
import { EU_COUNTRIES } from "./invoice";
import type { Customer, Invoice, Supplier } from "./types";

/** Who the customer is, as the form asks it: a business in SK, in CZ or elsewhere in the EU, or a private person. */
export type CustomerChoice = "SK" | "CZ" | "person" | "EU";

const isHome = (country: string) => country === "SK" || country === "CZ";

export function customerChoice(customer: Customer): CustomerChoice {
  if (customer.kind === "person") {
    return "person";
  }
  if (customer.country === "SK" || customer.country === "CZ") {
    return customer.country;
  }
  return "EU";
}

/** What changes in the customer when the user picks who it is. */
export function customerFor(
  choice: CustomerChoice,
  customer: Customer
): Partial<Customer> {
  if (choice === "person") {
    return { kind: "person" };
  }
  if (choice === "EU") {
    return {
      // A private person keeps the country picked for them before.
      country: isHome(customer.country) ? "DE" : customer.country,
      kind: "business",
    };
  }
  return { country: choice, kind: "business" };
}

/** The EU countries besides SK and CZ, by their name in the page's language. */
export function foreignCountries(
  locale: string
): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return EU_COUNTRIES.filter((code) => !isHome(code))
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** The supplier has all an invoice needs, so the form can fold into a summary. */
export function supplierComplete(supplier: Supplier): boolean {
  return [
    supplier.name,
    supplier.street,
    supplier.city,
    supplier.ico,
    supplier.register,
    supplier.iban,
  ].every((value) => value.trim().length > 0);
}

/** The supplier's registration numbers under the names their country uses. */
export function supplierIds(supplier: Supplier): string[] {
  const czech = supplier.country === "CZ";
  const ids: string[] = [];
  if (supplier.ico) {
    ids.push(`IČO ${supplier.ico}`);
  }
  if (!czech && supplier.dic) {
    ids.push(`DIČ ${supplier.dic}`);
  }
  if (supplier.vatId) {
    ids.push(`${czech ? "DIČ" : "IČ DPH"} ${supplier.vatId}`);
  }
  return ids;
}

/** The other customer whose issued invoice already has this number, or null. */
export function numberTakenBy(
  history: PaymentRecord[],
  invoice: Invoice
): string | null {
  const taken = findIssuedInvoice(history, invoice.number)?.invoice;
  const name = taken?.customer.name.trim();
  return name &&
    invoice.number.trim() !== "" &&
    name !== invoice.customer.name.trim()
    ? name
    : null;
}
