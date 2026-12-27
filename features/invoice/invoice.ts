import type { PaymentFormat } from "@/features/payment/format";
import type {
  Currency,
  PaymentFormData,
  PaymentRecord,
} from "@/features/payment/schema";
import { INVOICE_LABELS } from "./labels";
import type {
  Customer,
  Invoice,
  InvoiceItem,
  InvoiceLanguage,
  IssuedNumber,
  Supplier,
  SupplierCountry,
} from "./types";

/** EU member states a customer abroad can be in (ISO codes, Greece as GR). */
export const EU_COUNTRIES = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
] as const;

/** E-invoices between Slovak VAT payers are mandatory for supplies from this day (zákon 385/2025). */
export const EINVOICE_FROM = "2027-01-01";

export const DUE_DAYS = [7, 14, 30] as const;
const DEFAULT_DUE_DAYS = 14;
const MAX_VS_DIGITS = 10;
/** PAY by square and EPC carry a 70 character name, SPAYD 35. */
const NAME_LIMIT: Record<PaymentFormat, number> = {
  bysquare: 70,
  epc: 70,
  spayd: 35,
};

const NUMBER_RE = /^(?<head>.*?)(?<digits>\d+)(?<tail>\D*)$/u;
const YEAR_NUMBER_RE =
  /^(?<head>\D*)(?<year>20\d{2})(?<sep>\D?)(?<count>\d+)(?<tail>\D*)$/u;
/** "13/2026", "FV-13-2026": the counter before a year at the end. */
const TRAILING_YEAR_RE =
  /^(?<head>.*?)(?<count>\d+)(?<sep>\D+)(?<year>20\d{2})(?<tail>\D*)$/u;
/** How far back a year in a number may be before it reads as a plain counter. */
const YEAR_RESET_SPAN = 5;
const NON_DIGITS_RE = /\D/gu;

export function emptySupplier(country: SupplierCountry): Supplier {
  return {
    bic: "",
    city: "",
    country,
    dic: "",
    iban: "",
    ico: "",
    name: "",
    register: "",
    street: "",
    vatId: "",
    vatPayer: null,
  };
}

export function emptyCustomer(country: string): Customer {
  return {
    city: "",
    country,
    dic: "",
    ico: "",
    kind: "business",
    name: "",
    street: "",
    vatId: "",
  };
}

export function newItem(): InvoiceItem {
  return {
    description: "",
    id: crypto.randomUUID(),
    quantity: 1,
    unit: "",
    unitPrice: 0,
  };
}

/** Today in the user's time zone, as an ISO date. */
export function todayIso(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "2026-0013", "FA2026013": the number starts with its year. "20201" is more likely the 20 201st invoice than number 1 of 2020. */
function leadingYear(previous: string) {
  const groups = YEAR_NUMBER_RE.exec(previous)?.groups;
  return groups && (groups.sep !== "" || groups.count.length >= 3)
    ? groups
    : null;
}

/** "FA-2026-0013" written in a later year: the same pattern for the new year, counting from 1. */
function newYearNumber(previous: string, year: string): string | null {
  const groups = leadingYear(previous);
  if (!groups) {
    return null;
  }
  const age = Number(year) - Number(groups.year);
  if (age < 1 || age > YEAR_RESET_SPAN) {
    return null;
  }
  const first = "1".padStart(groups.count.length, "0");
  return `${groups.head}${year}${groups.sep}${first}${groups.tail}`;
}

/** "13/2026" → "14/2026", and in a later year "1/2027": the year at the end stays a year. */
function trailingYearNumber(previous: string, year: string): string | null {
  const groups = TRAILING_YEAR_RE.exec(previous)?.groups;
  if (!groups) {
    return null;
  }
  const age = Number(year) - Number(groups.year);
  const renew = age >= 1 && age <= YEAR_RESET_SPAN;
  const count = renew ? 1 : Number(groups.count) + 1;
  return `${groups.head}${String(count).padStart(groups.count.length, "0")}${groups.sep}${renew ? year : groups.year}${groups.tail}`;
}

/**
 * The number after the last one: its trailing digits go up by one and keep
 * their width ("2026-0013" → "2026-0014", "FA9" → "FA10"). A number with an
 * earlier year in it starts the new year at 1 ("2026-0013" in 2027 →
 * "2027-0001"); a year at the end is not the counter ("13/2026" →
 * "14/2026"). Without a previous invoice: "<year>-0001".
 */
export function nextInvoiceNumber(
  last: string | undefined,
  today: string,
  /** Numbers already issued: the suggestion skips them, so it never repeats one. */
  used: ReadonlySet<string> = new Set()
): string {
  let next = followingNumber(last, today);
  for (let tries = 0; used.has(next) && tries < 1000; tries += 1) {
    next = followingNumber(next, today);
  }
  return next;
}

function followingNumber(last: string | undefined, today: string): string {
  const year = today.slice(0, 4);
  const previous = last?.trim();
  const match = previous ? NUMBER_RE.exec(previous) : null;
  if (!(previous && match?.groups)) {
    return `${year}-0001`;
  }
  // A number that starts with its year has its counter at the end, even one
  // like 2023 ("2026-2023" → "2026-2024", not a year to renew).
  const renewed = leadingYear(previous)
    ? newYearNumber(previous, year)
    : trailingYearNumber(previous, year);
  if (renewed) {
    return renewed;
  }
  const { head, digits, tail } = match.groups;
  const next = String(Number(digits) + 1).padStart(digits.length, "0");
  return `${head}${next}${tail}`;
}

/** Later issue date first, then the higher number ("2026-0010" after "2026-0009"). */
function compareIssued(a: IssuedNumber, b: IssuedNumber): number {
  return (
    a.issueDate.localeCompare(b.issueDate) ||
    a.number.localeCompare(b.number, undefined, { numeric: true })
  );
}

/**
 * The invoice the next number follows: the one issued last, not the one
 * saved last, so sending an old invoice again does not pull the suggestion
 * back into a gap.
 */
export function latestIssued(
  issued: readonly IssuedNumber[]
): IssuedNumber | undefined {
  let latest: IssuedNumber | undefined;
  for (const entry of issued) {
    if (!latest || compareIssued(entry, latest) > 0) {
      latest = entry;
    }
  }
  return latest;
}

/**
 * The number for a new invoice: after the one issued last (by issue date,
 * then number), skipping every number already in history. The last issued
 * number is also kept apart from history, so clearing history does not
 * start the series over.
 */
export function suggestInvoiceNumber(
  history: PaymentRecord[],
  today: string,
  lastIssued: IssuedNumber | null = null
): string {
  const issued = history.flatMap((entry) =>
    entry.invoice
      ? [
          {
            issueDate: entry.invoice.issueDate,
            number: entry.invoice.number.trim(),
          },
        ]
      : []
  );
  if (lastIssued) {
    issued.push({ ...lastIssued, number: lastIssued.number.trim() });
  }
  const used = new Set(issued.map((entry) => entry.number));
  return nextInvoiceNumber(latestIssued(issued)?.number, today, used);
}

/** Cents, so sums of prices like 0.1 + 0.2 stay exact. */
function cents(value: number): number {
  return Math.round(value * 100);
}

/** Quantity in thousandths times price in cents, so 0,5 × 2,01 is 1,01 and not 1,00. */
export function lineTotal(item: InvoiceItem): number {
  const thousandths = Math.round(item.quantity * 1000);
  return Math.round((thousandths * cents(item.unitPrice)) / 1000) / 100;
}

export function invoiceTotal(items: InvoiceItem[]): number {
  return items.reduce((sum, item) => sum + cents(lineTotal(item)), 0) / 100;
}

/** The variable symbol: the one the user typed, else the digits of the invoice number (the last 10). */
export function invoiceVs(invoice: Invoice): string {
  if (invoice.vsOverride) {
    return invoice.vsOverride;
  }
  return invoice.number.replace(NON_DIGITS_RE, "").slice(-MAX_VS_DIGITS);
}

export function invoiceLanguage(invoice: Invoice): InvoiceLanguage {
  return invoice.supplier.country === "CZ" ? "cs" : "sk";
}

/** Where the payer is: a private person is taken to live in the supplier's country. */
export function payerCountry(invoice: Invoice): string {
  return invoice.customer.kind === "person"
    ? invoice.supplier.country
    : invoice.customer.country;
}

/**
 * A service to a business in another EU country: the customer pays the VAT
 * (reverse charge), so a non-payer registers for VAT before the supply (SK
 * § 7a, CZ identifikovaná osoba) and both VAT IDs go on the invoice.
 */
export function isCrossBorder(invoice: Invoice): boolean {
  return (
    invoice.customer.kind === "business" &&
    invoice.customer.country !== invoice.supplier.country
  );
}

/**
 * The QR format the payer's bank reads: PAY by square in Slovakia, QR Platba
 * (SPAYD) in Czechia, EPC QR elsewhere in the EU. It follows the payer, not
 * the supplier's IBAN.
 */
export function formatForPayer(invoice: Invoice): PaymentFormat {
  const country = payerCountry(invoice);
  if (country === "SK") {
    return "bysquare";
  }
  return country === "CZ" ? "spayd" : "epc";
}

export function currencyForSupplier(country: SupplierCountry): Currency {
  return country === "CZ" ? "CZK" : "EUR";
}

export function dueDate(invoice: Invoice): string {
  return invoice.issueDate ? addDays(invoice.issueDate, invoice.dueDays) : "";
}

export function supplyDate(invoice: Invoice): string {
  return invoice.deliveryDate || invoice.issueDate;
}

/** The payment the invoice asks for, which the QR encodes. */
export function invoicePayment(
  invoice: Invoice,
  format: PaymentFormat
): PaymentFormData {
  const { supplier } = invoice;
  const { title } = INVOICE_LABELS[invoiceLanguage(invoice)];
  const vs = invoiceVs(invoice);
  return {
    amount: invoiceTotal(invoice.items),
    bic: format === "epc" ? supplier.bic.trim() : "",
    constantSymbol: "",
    currency: format === "epc" ? "EUR" : invoice.currency,
    format,
    iban: supplier.iban,
    instantPayment: false,
    invoiceId: "",
    // EPC has no variable symbol: the number goes into the payment reference.
    paymentDueDate: format === "epc" ? "" : dueDate(invoice),
    paymentNote: invoice.number.trim()
      ? `${title} ${invoice.number.trim()}`
      : "",
    periodicity: "",
    purposeCode: "",
    recipientName: supplier.name.trim().slice(0, NAME_LIMIT[format]),
    specificSymbol: "",
    spaydReference: "",
    standingOrderDay: "",
    standingOrderLastDate: "",
    variableSymbol: format === "epc" ? "" : vs,
  };
}

export function newInvoice({
  lastNumber,
  supplier,
  today,
  used,
}: {
  lastNumber: string | undefined;
  supplier: Supplier;
  today: string;
  used?: ReadonlySet<string>;
}): Invoice {
  return {
    bilingual: false,
    currency: currencyForSupplier(supplier.country),
    customer: emptyCustomer(supplier.country),
    deliveryDate: "",
    dueDays: DEFAULT_DUE_DAYS,
    issueDate: today,
    items: [newItem()],
    number: nextInvoiceNumber(lastNumber, today, used),
    supplier,
    vsOverride: "",
  };
}

/** Why the generator does not issue this invoice as a PDF, when it is a VAT matter. */
export type VatBlock =
  /** SK VAT payer to a Slovak business from 1. 1. 2027: only a structured e-invoice is an invoice. */
  | "einvoice"
  /** Any other VAT payer: v1 calculates no VAT. */
  | "vatPayer"
  | null;

export function vatBlock(invoice: Invoice): VatBlock {
  const { customer, supplier } = invoice;
  if (supplier.vatPayer !== true) {
    return null;
  }
  const einvoice =
    supplier.country === "SK" &&
    customer.kind === "business" &&
    customer.country === "SK" &&
    supplyDate(invoice) >= EINVOICE_FROM;
  return einvoice ? "einvoice" : "vatPayer";
}

/** What the invoice still lacks before it can be issued; translation keys under `Invoice.missing`. */
export type InvoiceProblem =
  | "supplierName"
  | "supplierAddress"
  | "supplierIco"
  | "supplierRegister"
  | "vatPayer"
  | "customerName"
  | "customerAddress"
  | "customerVatId"
  | "supplierVatId"
  | "number"
  | "issueDate"
  | "items"
  | "total";

const filled = (value: string) => value.trim().length > 0;

function supplierProblems(supplier: Supplier): InvoiceProblem[] {
  const problems: InvoiceProblem[] = [];
  if (!filled(supplier.name)) {
    problems.push("supplierName");
  }
  if (!(filled(supplier.street) && filled(supplier.city))) {
    problems.push("supplierAddress");
  }
  if (!filled(supplier.ico)) {
    problems.push("supplierIco");
  }
  if (!filled(supplier.register)) {
    problems.push("supplierRegister");
  }
  if (supplier.vatPayer === null) {
    problems.push("vatPayer");
  }
  return problems;
}

function customerProblems(invoice: Invoice): InvoiceProblem[] {
  const { customer } = invoice;
  const problems: InvoiceProblem[] = [];
  if (!filled(customer.name)) {
    problems.push("customerName");
  }
  if (
    customer.kind === "business" &&
    !(filled(customer.street) && filled(customer.city))
  ) {
    problems.push("customerAddress");
  }
  if (isCrossBorder(invoice)) {
    if (!filled(invoice.supplier.vatId)) {
      problems.push("supplierVatId");
    }
    if (!filled(customer.vatId)) {
      problems.push("customerVatId");
    }
  }
  return problems;
}

export function invoiceProblems(invoice: Invoice): InvoiceProblem[] {
  const problems = [
    ...supplierProblems(invoice.supplier),
    ...customerProblems(invoice),
  ];
  if (!filled(invoice.number)) {
    problems.push("number");
  }
  if (!invoice.issueDate) {
    problems.push("issueDate");
  }
  const used = invoice.items.filter(
    (item) => filled(item.description) || item.unitPrice !== 0
  );
  if (used.length === 0 || used.some((item) => !filled(item.description))) {
    problems.push("items");
  } else if (invoiceTotal(invoice.items) <= 0) {
    problems.push("total");
  }
  return problems;
}

/** Items that hold something: an empty last row is a place to type, not a line of the invoice. */
export function printedItems(items: InvoiceItem[]): InvoiceItem[] {
  return items.filter(
    (item) => filled(item.description) || item.unitPrice !== 0
  );
}
