import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { DraftField } from "./draft";
import { useDraftData, useDraftTouched } from "./draft-store";
import type { PaymentFormData } from "./schema";
import { createPaymentFormSchema } from "./schema";

export type FieldErrors = Partial<Record<DraftField, string>>;

export interface DraftStatus {
  /** Every invalid field with its first message. */
  errors: FieldErrors;
  /** What the QR still waits for: the required fields left empty. */
  missing: ("iban" | "recipientName")[];
  /** The validated payment, or null while the draft is invalid. */
  payment: PaymentFormData | null;
  /** Errors of fields the user has left or that came filled: the ones to show. */
  visibleErrors: FieldErrors;
}

export function useDraftStatus(): DraftStatus {
  const data = useDraftData();
  const touched = useDraftTouched();
  const tv = useTranslations("Validation");
  const schema = useMemo(() => createPaymentFormSchema(tv), [tv]);

  const parsed = useMemo(() => {
    const result = schema.safeParse(data);
    if (result.success) {
      return { errors: {}, payment: result.data };
    }
    const errors: FieldErrors = {};
    for (const issue of result.error.issues) {
      const field = issue.path[0] as DraftField | undefined;
      if (field && !errors[field]) {
        errors[field] = issue.message;
      }
    }
    return { errors, payment: null };
  }, [schema, data]);

  return useMemo(() => {
    const visibleErrors: FieldErrors = {};
    for (const [field, message] of Object.entries(parsed.errors)) {
      if (touched[field as DraftField]) {
        visibleErrors[field as DraftField] = message;
      }
    }
    const missing: DraftStatus["missing"] = [];
    if (!data.iban.trim()) {
      missing.push("iban");
    }
    if (data.format !== "spayd" && !data.recipientName?.trim()) {
      missing.push("recipientName");
    }
    return { ...parsed, missing, visibleErrors };
  }, [parsed, touched, data.iban, data.format, data.recipientName]);
}
