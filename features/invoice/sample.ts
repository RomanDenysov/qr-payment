import type { PaymentFormData } from "@/features/payment/schema";
import {
  currencyForSupplier,
  emptyCustomer,
  formatForPayer,
  invoicePayment,
  todayIso,
} from "./invoice";
import type { Invoice, SupplierCountry } from "./types";

/** Made-up parties: a sample must never look like someone's real invoice. */
const SAMPLE_PARTIES = {
  CZ: {
    customer: {
      city: "602 00 Brno",
      ico: "87654321",
      name: "Vzorová firma s.r.o.",
      street: "Dlouhá 12",
    },
    item: "Tvorba webové stránky",
    supplier: {
      city: "110 00 Praha 1",
      iban: "CZ6508000000192000145399",
      ico: "12345678",
      name: "Jan Novák",
      register: "Zapsán v živnostenském rejstříku",
      street: "Hlavní 1",
    },
  },
  SK: {
    customer: {
      city: "811 01 Bratislava",
      ico: "87654321",
      name: "Vzorová firma s.r.o.",
      street: "Dlhá 12",
    },
    item: "Tvorba webovej stránky",
    supplier: {
      city: "040 01 Košice",
      iban: "SK3112000000198742637541",
      ico: "12345678",
      name: "Ján Novák",
      register: "Živnostenský register OÚ Košice, č. 820-12345",
      street: "Hlavná 1",
    },
  },
} as const;

/**
 * A filled-in invoice to show what the PDF looks like before the user types
 * anything. It is built apart from the draft: it takes no number and never
 * reaches history or the supplier profile.
 */
export function sampleInvoice(country: SupplierCountry): {
  invoice: Invoice;
  payment: PaymentFormData;
} {
  const parties = SAMPLE_PARTIES[country];
  const invoice: Invoice = {
    bilingual: false,
    currency: currencyForSupplier(country),
    customer: { ...emptyCustomer(country), ...parties.customer },
    deliveryDate: "",
    dueDays: 14,
    issueDate: todayIso(),
    items: [
      {
        description: parties.item,
        id: "sample",
        quantity: 1,
        unit: "ks",
        unitPrice: country === "CZ" ? 12_000 : 450,
      },
    ],
    number: "VZOR-0001",
    supplier: {
      bic: "",
      country,
      dic: "",
      vatId: "",
      vatPayer: false,
      ...parties.supplier,
    },
    vsOverride: "",
  };
  return { invoice, payment: invoicePayment(invoice, formatForPayer(invoice)) };
}
