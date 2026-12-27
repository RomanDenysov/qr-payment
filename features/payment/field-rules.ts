import { sanitizeForEpc } from "@/lib/sanitize";
import type { PaymentFormat } from "./format";

/**
 * What each payment field may hold, once for the form, the REST API, the CSV
 * import, share links and WebMCP. Plain constants and predicates: no zod, no
 * messages, so a page can use them without loading a schema.
 *
 * What differs on purpose stays with the caller: 0 means "no amount" in the
 * form and in share links, while the API and the CSV reject it (there, no
 * amount is a missing one).
 */

export const MAX_AMOUNT = 999_999_999.99;
export const MIN_AMOUNT = 0.01;

/** Longest value of each text field, before a format's own limits. */
export const MAX_LENGTH = {
  bic: 11,
  constantSymbol: 4,
  invoiceId: 10,
  paymentNote: 140,
  purposeCode: 4,
  recipientName: 70,
  spaydReference: 16,
  specificSymbol: 10,
  variableSymbol: 10,
} as const;

/** SPAYD allows a shorter name and message than the other formats. */
export const SPAYD_MAX_LENGTH = { paymentNote: 60, recipientName: 35 } as const;

/**
 * Optional fields only some formats can carry. `bic` is valid for all, so it
 * is not listed.
 */
export const FIELD_FORMATS = {
  variableSymbol: ["bysquare", "spayd"],
  specificSymbol: ["bysquare", "spayd"],
  constantSymbol: ["bysquare", "spayd"],
  paymentDueDate: ["bysquare", "spayd"],
  invoiceId: ["bysquare"],
  spaydReference: ["spayd"],
  purposeCode: ["epc"],
  instantPayment: ["spayd"],
} as const satisfies Record<string, readonly PaymentFormat[]>;

export const BIC_RE =
  /^[A-Za-z]{4}[A-Za-z]{2}[A-Za-z0-9]{2}(?:[A-Za-z0-9]{3})?$/u;
export const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/u;
const DIGITS_RE = /^\d*$/u;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;
const LETTER_OR_DIGIT_RE = /[A-Za-z0-9]/u;

/** Fields that are filled although the format cannot carry them. */
export function unsupportedFields(
  data: Record<string, unknown>,
  format: PaymentFormat
): string[] {
  return Object.entries(FIELD_FORMATS)
    .filter(
      ([field, formats]) =>
        data[field] && !(formats as readonly PaymentFormat[]).includes(format)
    )
    .map(([field]) => field);
}

/** Empty counts as digits: every symbol is optional. */
export function isDigits(value: string): boolean {
  return DIGITS_RE.test(value);
}

/** The BIC as the QR carries it. */
export function normalizeBic(value: string): string {
  return value.trim().toUpperCase();
}

export function isBic(value: string): boolean {
  return BIC_RE.test(normalizeBic(value));
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value);
}

/** `YYYY-MM-DD` naming a real day: 2026-02-31 is not one. */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/**
 * Rounds half up as a person does on paper: 1.005 is 1.01, although the
 * nearest double lies below it. 15 significant digits drop the float noise
 * and keep every amount up to the maximum exact.
 */
export function roundToCents(amount: number): number {
  return Math.round(Number((amount * 100).toPrecision(15))) / 100;
}

export type EpcTextProblem = "unreadable" | "tooLong";

/**
 * EPC QR carries plain ASCII, so a text is judged by what is left of it: a
 * Cyrillic name loses every letter, and "ä" grows to "ae".
 */
export function epcTextProblem(
  value: string,
  field: "recipientName" | "paymentNote"
): EpcTextProblem | null {
  const encoded = sanitizeForEpc(value);
  if (!LETTER_OR_DIGIT_RE.test(encoded)) {
    return "unreadable";
  }
  return encoded.length > MAX_LENGTH[field] ? "tooLong" : null;
}
