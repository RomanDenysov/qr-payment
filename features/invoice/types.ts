import type { Currency } from "@/features/payment/schema";

/** Countries a supplier can invoice from: the generator knows their legal texts. */
export type SupplierCountry = "SK" | "CZ";

/** A firm or a person on an invoice, as it is printed. */
export interface Party {
  /** "040 01 Košice": postcode and town on one line, as it is printed. */
  city: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  dic: string;
  ico: string;
  name: string;
  street: string;
  /** IČ DPH / DIČ for VAT, with the country prefix (SK2023456789, DE123456789). */
  vatId: string;
}

export interface Supplier extends Party {
  bic: string;
  country: SupplierCountry;
  iban: string;
  /** The register entry the law asks for: § 3a ObZ in SK, § 435 OZ in CZ. */
  register: string;
  /** Unanswered until the user says; v1 issues PDFs to non-payers only. */
  vatPayer: boolean | null;
}

/** "business" is a firm or a sole trader with an IČO; a cross-border business needs VAT IDs on both sides. */
export type CustomerKind = "business" | "person";

export interface Customer extends Party {
  kind: CustomerKind;
}

export interface InvoiceItem {
  description: string;
  id: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

/** The invoice being edited, part of the draft. Amount, VS and note of the QR follow from it. */
export interface Invoice {
  /** Labels in the supplier's language and in English, for a customer abroad. */
  bilingual: boolean;
  currency: Currency;
  customer: Customer;
  /** Date of supply when it differs from the issue date, ISO; empty when it does not. */
  deliveryDate: string;
  dueDays: number;
  /** ISO date. */
  issueDate: string;
  items: InvoiceItem[];
  number: string;
  supplier: Supplier;
  /** A variable symbol the user typed instead of the one from the number; empty to follow the number. */
  vsOverride: string;
}

export type InvoiceLanguage = "sk" | "cs" | "en";

/** The last invoice this browser issued. Kept apart from history, so clearing history does not restart the numbering. */
export interface IssuedNumber {
  issueDate: string;
  number: string;
}
