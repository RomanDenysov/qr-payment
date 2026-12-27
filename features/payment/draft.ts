import { electronicFormatIBAN, isValidIBAN } from "ibantools";
import type { PaymentFormat } from "./format";
import type {
  Currency,
  HistoryPayment,
  PaymentFormData,
  PaymentRecord,
} from "./schema";

/**
 * The invoice a payment can belong to. The payment feature only carries it;
 * the rules that read and change it are in features/invoice.
 */
export type AttachedInvoice = NonNullable<HistoryPayment["invoice"]>;

/** The payment being edited. The form, the QR preview and the studio all read this one object. */
export interface Draft {
  data: PaymentFormData;
  /**
   * The user picked the format. Until then it follows the IBAN's country:
   * PAY by square for SK, SPAYD for CZ, EPC QR elsewhere.
   */
  formatChosen?: boolean;
  /**
   * The history entry this draft created and keeps up to date. Unset until
   * the draft is saved, and when it matched an entry it did not create, so
   * editing a payment picked from history never rewrites that entry.
   */
  historyId?: string;
  /** New for every payment: after Clear, and when one is loaded from history or the reader. */
  id: string;
  /**
   * The invoice the payment belongs to. Kept while the user looks at the
   * plain QR form, so switching back does not lose it.
   */
  invoice?: AttachedInvoice;
  /** "invoice": the form edits `invoice` and the payment follows from it. */
  mode?: DraftMode;
  /** The draft reached a working QR once and was counted (qr_valid). */
  reachedValid?: boolean;
  /**
   * History fingerprint of the payment when it was last saved, or when the
   * user removed it from history. While the payment still matches, the
   * automatic save skips it: a reload does not move its entry to the top, and
   * a payment deleted from history does not come back on its own.
   */
  savedFingerprint?: string;
}

export type DraftField = keyof PaymentFormData;

export type DraftMode = "qr" | "invoice";

/** The format a payer in the IBAN's country most likely scans. Null while the IBAN is not valid. */
export function formatForIban(iban: string): PaymentFormat | null {
  const electronic = electronicFormatIBAN(iban);
  if (!(electronic && isValidIBAN(electronic))) {
    return null;
  }
  const country = electronic.slice(0, 2);
  if (country === "SK") {
    return "bysquare";
  }
  return country === "CZ" ? "spayd" : "epc";
}

export const EMPTY_PAYMENT: PaymentFormData = {
  format: "bysquare",
  currency: "EUR",
  iban: "",
  amount: 0,
  variableSymbol: "",
  specificSymbol: "",
  constantSymbol: "",
  recipientName: "",
  paymentNote: "",
  bic: "",
  paymentDueDate: "",
  invoiceId: "",
  spaydReference: "",
  purposeCode: "",
  instantPayment: false,
  periodicity: "",
  standingOrderDay: "",
  standingOrderLastDate: "",
};

const DRAFT_FIELDS = Object.keys(EMPTY_PAYMENT) as DraftField[];

/** Fields copied over when a payment is picked in the IBAN suggestions: all but the amount, which usually differs. */
export const SUGGESTION_FIELDS = [
  "format",
  "currency",
  "recipientName",
  "variableSymbol",
  "specificSymbol",
  "constantSymbol",
  "paymentNote",
  "bic",
  "paymentDueDate",
  "invoiceId",
  "spaydReference",
  "purposeCode",
  "instantPayment",
  "periodicity",
  "standingOrderDay",
  "standingOrderLastDate",
] as const satisfies DraftField[];

/** The currency a format forces: EPC is euro only, SPAYD is mostly paid in crowns. */
export function currencyForFormat(
  format: PaymentFormat,
  current: Currency
): Currency {
  if (format === "epc") {
    return "EUR";
  }
  if (format === "spayd") {
    return "CZK";
  }
  return current;
}

/**
 * Form data out of anything payment-shaped (a history entry, a decoded QR, a
 * stored draft): record metadata is dropped and fields an older record lacks
 * get their empty value.
 */
export function toPaymentData(
  source: Partial<PaymentRecord> | PaymentFormData
): PaymentFormData {
  const data = { ...EMPTY_PAYMENT };
  for (const field of DRAFT_FIELDS) {
    const value = (source as Partial<PaymentFormData>)[field];
    if (value !== undefined && value !== null) {
      (data as Record<DraftField, unknown>)[field] = value;
    }
  }
  return data;
}

export function emptyDraft(format: PaymentFormat, currency: Currency): Draft {
  return {
    data: { ...EMPTY_PAYMENT, format, currency },
    id: crypto.randomUUID(),
  };
}

/** Fields that hold something, so a loaded payment shows its errors without waiting for a blur. */
export function filledFields(data: PaymentFormData): DraftField[] {
  return DRAFT_FIELDS.filter((field) => {
    const value = data[field];
    return typeof value === "number" ? value > 0 : Boolean(value);
  });
}

/** Fields whose values differ, in form order. */
export function changedFields(
  previous: PaymentFormData,
  next: PaymentFormData
): DraftField[] {
  return DRAFT_FIELDS.filter((field) => previous[field] !== next[field]);
}
