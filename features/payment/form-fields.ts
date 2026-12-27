import type { DraftField } from "./draft";
import { SUGGESTION_FIELDS, toPaymentData } from "./draft";
import type { PaymentFormat } from "./format";
import { FORMAT_LABELS } from "./format";
import type { OptionalFieldKey } from "./optional-fields";
import { OPTIONAL_FIELDS, OPTIONAL_FIELDS_BY_FORMAT } from "./optional-fields";
import type { PaymentFormData, PaymentRecord } from "./schema";
import type { FieldErrors } from "./use-draft-status";

/** One message in the shape `FieldError` takes. */
export function errorList(message: string | undefined) {
  return message ? [{ message }] : undefined;
}

/** Fields of the IBAN suggestion a user picks, the amount aside. */
export function suggestionFields(
  payment: PaymentRecord
): Partial<PaymentFormData> {
  const data = toPaymentData(payment);
  return Object.fromEntries(
    SUGGESTION_FIELDS.map((field) => [field, data[field]])
  ) as Partial<PaymentFormData>;
}

/**
 * The format's optional fields, split into those in the form (opted in, or
 * holding a value such as one filled from history) and those still to offer.
 */
export function splitOptionalFields(
  data: PaymentFormData,
  enabled: readonly OptionalFieldKey[]
): { hidden: OptionalFieldKey[]; visible: OptionalFieldKey[] } {
  const hidden: OptionalFieldKey[] = [];
  const visible: OptionalFieldKey[] = [];
  for (const key of OPTIONAL_FIELDS_BY_FORMAT[data.format]) {
    const shown = enabled.includes(key) || Boolean(data[key]);
    (shown ? visible : hidden).push(key);
  }
  return { hidden, visible };
}

/** The empty values an optional field leaves behind when it is taken out of the form. */
export function clearedOptionalField(
  key: OptionalFieldKey
): Partial<PaymentFormData> {
  const { inputType } = OPTIONAL_FIELDS[key];
  return {
    [key]: inputType === "checkbox" ? false : "",
    ...(inputType === "standingOrder" && {
      standingOrderDay: "",
      standingOrderLastDate: "",
    }),
  };
}

/**
 * Which filled fields show an error, e.g. "iban,variableSymbol". Empty
 * required fields are left out: a user tabbing past them has not failed
 * anything yet. Field names only, never the values.
 */
export function shownErrorFields(
  errors: FieldErrors,
  data: PaymentFormData
): string {
  return (Object.keys(errors) as DraftField[])
    .filter((field) => Boolean(data[field]))
    .sort()
    .join(",");
}

/** The format a landing page asked for with /?format=epc, when it is one we know. */
export function requestedFormat(search: string): PaymentFormat | null {
  const requested = new URLSearchParams(search).get("format");
  return requested && requested in FORMAT_LABELS
    ? (requested as PaymentFormat)
    : null;
}
