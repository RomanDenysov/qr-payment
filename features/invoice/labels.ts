import type { Currency } from "@/features/payment/schema";
import type { InvoiceLanguage, Party } from "./types";

/**
 * The words printed on the invoice. They follow the supplier's country, not
 * the language of the page: a Slovak supplier browsing in English still
 * issues a Slovak invoice.
 */
export interface InvoiceLabels {
  bankTransfer: string;
  bic: string;
  customer: string;
  deliveryDate: string;
  description: string;
  dic: string;
  dueDate: string;
  iban: string;
  ico: string;
  issueDate: string;
  nonPayer: string;
  paymentMethod: string;
  quantity: string;
  reference: string;
  reverseCharge: string;
  scanHint: string;
  supplier: string;
  title: string;
  total: string;
  totalDue: string;
  unitPrice: string;
  vatId: string;
  vs: string;
}

export const INVOICE_LABELS: Record<InvoiceLanguage, InvoiceLabels> = {
  sk: {
    bankTransfer: "Prevodom na účet",
    bic: "BIC",
    customer: "Odberateľ",
    deliveryDate: "Dátum dodania",
    description: "Popis",
    dic: "DIČ",
    dueDate: "Dátum splatnosti",
    iban: "IBAN",
    ico: "IČO",
    issueDate: "Dátum vystavenia",
    nonPayer: "Dodávateľ nie je platiteľ DPH.",
    paymentMethod: "Spôsob úhrady",
    quantity: "Množstvo",
    reference: "Referencia",
    reverseCharge: "Prenesenie daňovej povinnosti",
    scanHint: "Zaplaťte naskenovaním v aplikácii banky",
    supplier: "Dodávateľ",
    title: "Faktúra",
    total: "Spolu",
    totalDue: "Na úhradu",
    unitPrice: "Cena za j.",
    vatId: "IČ DPH",
    vs: "Variabilný symbol",
  },
  cs: {
    bankTransfer: "Převodem na účet",
    bic: "BIC",
    customer: "Odběratel",
    deliveryDate: "Datum dodání",
    description: "Popis",
    dic: "DIČ",
    dueDate: "Datum splatnosti",
    iban: "IBAN",
    ico: "IČO",
    issueDate: "Datum vystavení",
    nonPayer: "Dodavatel není plátcem DPH.",
    paymentMethod: "Způsob úhrady",
    quantity: "Množství",
    reference: "Reference",
    reverseCharge: "Daň odvede zákazník",
    scanHint: "Zaplaťte naskenováním v aplikaci banky",
    supplier: "Dodavatel",
    title: "Faktura",
    total: "Celkem",
    totalDue: "K úhradě",
    unitPrice: "Cena za j.",
    vatId: "IČ DPH",
    vs: "Variabilní symbol",
  },
  en: {
    bankTransfer: "Bank transfer",
    bic: "BIC",
    customer: "Customer",
    deliveryDate: "Date of supply",
    description: "Description",
    dic: "Tax ID",
    dueDate: "Due date",
    iban: "IBAN",
    ico: "Reg. no.",
    issueDate: "Issue date",
    nonPayer: "The supplier is not registered for VAT.",
    paymentMethod: "Payment method",
    quantity: "Qty",
    reference: "Reference",
    reverseCharge: "Reverse charge",
    scanHint: "Scan in your banking app to pay",
    supplier: "Supplier",
    title: "Invoice",
    total: "Amount",
    totalDue: "Total due",
    unitPrice: "Unit price",
    vatId: "VAT ID",
    vs: "Reference",
  },
};

export type LabelKey = keyof InvoiceLabels;

/** A label in the invoice language, followed by its English one on a bilingual invoice: "Faktúra / Invoice". */
export function labeler(language: InvoiceLanguage, bilingual: boolean) {
  const own = INVOICE_LABELS[language];
  const english = INVOICE_LABELS.en;
  return (key: LabelKey): string =>
    bilingual && own[key] !== english[key]
      ? `${own[key]} / ${english[key]}`
      : own[key];
}

/** A Czech VAT ID is called DIČ; elsewhere the label says VAT. */
export function vatIdLabelKey(party: Party): LabelKey {
  return party.country === "CZ" ? "dic" : "vatId";
}

const NUMBER_LOCALE: Record<InvoiceLanguage, string> = {
  cs: "cs-CZ",
  en: "en-GB",
  sk: "sk-SK",
};

/** "1 240,00 EUR" on a Slovak invoice, "18 500,00 Kč" on a Czech one. */
export function formatMoney(
  value: number,
  currency: Currency,
  language: InvoiceLanguage
): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[language], {
    currency,
    currencyDisplay: language === "cs" ? "symbol" : "code",
    style: "currency",
  }).format(value);
}

export function formatQuantity(
  value: number,
  language: InvoiceLanguage
): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[language], {
    maximumFractionDigits: 3,
  }).format(value);
}

/** "11. 12. 2026", as Slovak and Czech invoices write it. */
export function formatDate(iso: string): string {
  if (!iso) {
    return "";
  }
  const [year, month, day] = iso.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}

/** The country's name in the invoice language, for an address abroad. */
export function countryName(code: string, language: InvoiceLanguage): string {
  try {
    return (
      new Intl.DisplayNames([NUMBER_LOCALE[language]], { type: "region" }).of(
        code
      ) ?? code
    );
  } catch {
    return code;
  }
}
