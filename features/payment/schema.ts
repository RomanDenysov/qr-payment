import z from "zod";
import type { Invoice } from "@/features/invoice/types";
import {
  epcTextProblem,
  isBic,
  isDigits,
  isIsoDate,
  MAX_AMOUNT,
  MAX_LENGTH,
  normalizeBic,
  roundToCents,
  SPAYD_MAX_LENGTH,
} from "./field-rules";
import { parseIban } from "./parse-iban";
import type { Periodicity } from "./standing-order";
import { hasPaymentDay, maxPaymentDay, PERIODICITIES } from "./standing-order";

const SPAYD_LENGTH_LIMITS = [
  ["recipientName", SPAYD_MAX_LENGTH.recipientName, "max35chars"],
  ["paymentNote", SPAYD_MAX_LENGTH.paymentNote, "max60chars"],
] as const;

const EPC_TEXT_LIMITS = [
  ["recipientName", "max70chars"],
  ["paymentNote", "max140chars"],
] as const;

/** Day range and end date of a PAY by square standing order. */
function addStandingOrderIssues(
  data: {
    format: string;
    periodicity?: Periodicity | "";
    standingOrderDay?: string;
    standingOrderLastDate?: string;
    paymentDueDate?: string;
  },
  ctx: z.RefinementCtx,
  t: (key: string) => string
) {
  const { periodicity } = data;
  if (data.format !== "bysquare" || !periodicity) {
    return;
  }
  if (data.standingOrderDay && hasPaymentDay(periodicity)) {
    const day = Number(data.standingOrderDay);
    if (!Number.isInteger(day) || day < 1 || day > maxPaymentDay(periodicity)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: t("standingOrderDayInvalid"),
        path: ["standingOrderDay"],
      });
    }
  }
  if (
    data.standingOrderLastDate &&
    data.paymentDueDate &&
    data.standingOrderLastDate < data.paymentDueDate
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: t("standingOrderLastDateBeforeFirst"),
      path: ["standingOrderLastDate"],
    });
  }
}

function addSpaydLengthIssues(
  data: { format: string; recipientName?: string; paymentNote?: string },
  ctx: z.RefinementCtx,
  t: (key: string) => string
) {
  if (data.format !== "spayd") {
    return;
  }
  for (const [field, max, key] of SPAYD_LENGTH_LIMITS) {
    if ((data[field]?.length ?? 0) > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: t(key),
        path: [field],
      });
    }
  }
}

/** EPC turns the texts into plain ASCII: what is left must still say something and fit. */
function addEpcTextIssues(
  data: { format: string; recipientName?: string; paymentNote?: string },
  ctx: z.RefinementCtx,
  t: (key: string) => string
) {
  if (data.format !== "epc") {
    return;
  }
  for (const [field, tooLongKey] of EPC_TEXT_LIMITS) {
    const value = data[field];
    const problem = value?.trim() ? epcTextProblem(value, field) : null;
    if (problem) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: t(problem === "tooLong" ? tooLongKey : "epcLatinOnly"),
        path: [field],
      });
    }
  }
}

export function createPaymentFormSchema(t: (key: string) => string) {
  return z
    .object({
      format: z.enum(["bysquare", "epc", "spayd"]),
      currency: z.enum(["EUR", "CZK"]).optional(),
      iban: z
        .string()
        .min(1, t("ibanRequired"))
        .refine((val) => parseIban(val) !== null, t("ibanInvalid")),
      // 0 is an empty field: the payer fills the amount in.
      amount: z
        .number()
        .min(0)
        .refine((val) => val === 0 || roundToCents(val) > 0, t("amountMin")),
      variableSymbol: z
        .string()
        .max(MAX_LENGTH.variableSymbol, t("max10chars"))
        .refine(isDigits, t("digitsOnly"))
        .optional(),
      specificSymbol: z
        .string()
        .max(MAX_LENGTH.specificSymbol, t("max10chars"))
        .refine(isDigits, t("digitsOnly"))
        .optional(),
      constantSymbol: z
        .string()
        .max(MAX_LENGTH.constantSymbol, t("max4chars"))
        .refine(isDigits, t("digitsOnly"))
        .optional(),
      recipientName: z
        .string()
        .max(MAX_LENGTH.recipientName, t("max70chars"))
        .optional(),
      paymentNote: z
        .string()
        .max(MAX_LENGTH.paymentNote, t("max140chars"))
        .optional(),
      bic: z
        .string()
        .refine(
          (val) => normalizeBic(val).length <= MAX_LENGTH.bic,
          t("max11chars")
        )
        .optional(),
      paymentDueDate: z
        .string()
        .refine((val) => !val || isIsoDate(val), t("dueDateInvalid"))
        .optional(),
      invoiceId: z
        .string()
        .max(MAX_LENGTH.invoiceId, t("max10chars"))
        .optional(),
      spaydReference: z
        .string()
        .max(MAX_LENGTH.spaydReference, t("max16chars"))
        .refine(isDigits, t("digitsOnly"))
        .optional(),
      purposeCode: z
        .string()
        .max(MAX_LENGTH.purposeCode, t("max4chars"))
        .optional(),
      instantPayment: z.boolean().optional(),
      // PAY by square standing order. An empty periodicity means a one-off
      // payment.
      periodicity: z.union([z.enum(PERIODICITIES), z.literal("")]).optional(),
      standingOrderDay: z.string().refine(isDigits, t("digitsOnly")).optional(),
      standingOrderLastDate: z
        .string()
        .refine((val) => !val || isIsoDate(val), t("dueDateInvalid"))
        .optional(),
    })
    .superRefine((data, ctx) => {
      if (data.format === "epc" && data.currency !== "EUR") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("epcEurOnly"),
          path: ["currency"],
        });
      }

      // EPC needs the name by spec. PAY by square needs it since spec 1.2.0
      // (October 2025): Slovak banks verify the payee name against the IBAN.
      if (data.format !== "spayd" && !data.recipientName?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("recipientRequired"),
          path: ["recipientName"],
        });
      }

      addEpcTextIssues(data, ctx, t);
      addSpaydLengthIssues(data, ctx, t);
      addStandingOrderIssues(data, ctx, t);

      if (data.bic?.trim() && !isBic(data.bic)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("bicInvalid"),
          path: ["bic"],
        });
      }

      if (data.amount > MAX_AMOUNT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            data.format === "epc" ? t("epcMaxAmount") : t("bysquareMaxAmount"),
          path: ["amount"],
        });
      }
    });
}

export type PaymentFormData = z.infer<
  ReturnType<typeof createPaymentFormSchema>
>;

export type Currency = NonNullable<PaymentFormData["currency"]>;

/** A payment as history keeps it: with the invoice it was issued on, if any. */
export type HistoryPayment = PaymentFormData & { invoice?: Invoice };

export type PaymentRecord = HistoryPayment & {
  id: string;
  createdAt: string;
  qrDataUrl?: string;
  name?: string;
};
