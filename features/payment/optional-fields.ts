import type { PaymentFormat } from "./format";

/**
 * Optional payment fields the standards support but the form hides by default.
 * Users opt them in per format via the "Fields" config menu. Each key maps to a
 * field on PaymentFormData and is consumed by buildQrPayload / the encoders.
 */
export type OptionalFieldKey =
  | "specificSymbol"
  | "constantSymbol"
  | "paymentDueDate"
  | "invoiceId"
  | "bic"
  | "spaydReference"
  | "purposeCode"
  | "instantPayment"
  | "periodicity";

export interface OptionalFieldConfig {
  inputMode?: "numeric" | "text";
  /** "standingOrder" renders the whole standing order group (periodicity,
   * payment day, end date), keyed by its periodicity. */
  inputType: "text" | "date" | "checkbox" | "standingOrder";
  key: OptionalFieldKey;
  /** Translation key under the PaymentForm namespace. */
  labelKey: string;
  maxLength?: number;
  /** Translation key for the input placeholder (text inputs only). */
  placeholderKey?: string;
}

export const OPTIONAL_FIELDS: Record<OptionalFieldKey, OptionalFieldConfig> = {
  specificSymbol: {
    key: "specificSymbol",
    labelKey: "specificSymbol",
    inputType: "text",
    inputMode: "numeric",
    maxLength: 10,
  },
  constantSymbol: {
    key: "constantSymbol",
    labelKey: "constantSymbol",
    placeholderKey: "constantSymbolPlaceholder",
    inputType: "text",
    inputMode: "numeric",
    maxLength: 4,
  },
  paymentDueDate: {
    key: "paymentDueDate",
    labelKey: "dueDate",
    inputType: "date",
  },
  invoiceId: {
    key: "invoiceId",
    labelKey: "invoiceId",
    placeholderKey: "invoiceIdPlaceholder",
    inputType: "text",
    maxLength: 10,
  },
  bic: {
    key: "bic",
    labelKey: "bic",
    placeholderKey: "bicPlaceholder",
    inputType: "text",
    maxLength: 11,
  },
  spaydReference: {
    key: "spaydReference",
    labelKey: "spaydReference",
    placeholderKey: "spaydReferencePlaceholder",
    inputType: "text",
    inputMode: "numeric",
    maxLength: 16,
  },
  purposeCode: {
    key: "purposeCode",
    labelKey: "purposeCode",
    placeholderKey: "purposeCodePlaceholder",
    inputType: "text",
    maxLength: 4,
  },
  instantPayment: {
    key: "instantPayment",
    labelKey: "instantPayment",
    inputType: "checkbox",
  },
  periodicity: {
    key: "periodicity",
    labelKey: "standingOrder",
    inputType: "standingOrder",
  },
};

export const OPTIONAL_FIELDS_BY_FORMAT: Record<
  PaymentFormat,
  OptionalFieldKey[]
> = {
  bysquare: [
    "specificSymbol",
    "constantSymbol",
    "paymentDueDate",
    "invoiceId",
    "bic",
    "periodicity",
  ],
  spayd: [
    "specificSymbol",
    "constantSymbol",
    "paymentDueDate",
    "bic",
    "spaydReference",
    "instantPayment",
  ],
  epc: ["purposeCode"],
};
