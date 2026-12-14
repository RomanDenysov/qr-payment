import { electronicFormatIBAN, isValidIBAN } from "ibantools";
import z from "zod";
import type { Invoice } from "@/features/invoice/types";
import type { Periodicity } from "./standing-order";
import { hasPaymentDay, maxPaymentDay, PERIODICITIES } from "./standing-order";

const BIC_RE = /^[A-Za-z]{4}[A-Za-z]{2}[A-Za-z0-9]{2}(?:[A-Za-z0-9]{3})?$/u;
const DIGITS_RE = /^\d*$/u;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;

// SPAYD allows a shorter name and message than the other formats; the encoder
// would cut anything longer.
const SPAYD_LENGTH_LIMITS = [
  ["recipientName", 35, "max35chars"],
  ["paymentNote", 60, "max60chars"],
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

export function createPaymentFormSchema(t: (key: string) => string) {
  return z
    .object({
      format: z.enum(["bysquare", "epc", "spayd"]),
      currency: z.enum(["EUR", "CZK"]).optional(),
      iban: z
        .string()
        .min(1, t("ibanRequired"))
        .refine(
          (val) => {
            const electronic = electronicFormatIBAN(val);
            return electronic && isValidIBAN(electronic);
          },
          { message: t("ibanInvalid") }
        ),
      amount: z.number().min(0),
      variableSymbol: z
        .string()
        .max(10, t("max10chars"))
        .refine((val) => DIGITS_RE.test(val), t("digitsOnly"))
        .optional(),
      specificSymbol: z
        .string()
        .max(10, t("max10chars"))
        .refine((val) => DIGITS_RE.test(val), t("digitsOnly"))
        .optional(),
      constantSymbol: z
        .string()
        .max(4, t("max4chars"))
        .refine((val) => DIGITS_RE.test(val), t("digitsOnly"))
        .optional(),
      recipientName: z.string().max(70, t("max70chars")).optional(),
      paymentNote: z.string().max(140, t("max140chars")).optional(),
      bic: z.string().max(11, t("max11chars")).optional(),
      paymentDueDate: z
        .string()
        .refine((val) => !val || ISO_DATE_RE.test(val), t("dueDateInvalid"))
        .optional(),
      invoiceId: z.string().max(10, t("max10chars")).optional(),
      spaydReference: z
        .string()
        .max(16, t("max16chars"))
        .refine((val) => DIGITS_RE.test(val), t("digitsOnly"))
        .optional(),
      purposeCode: z.string().max(4, t("max4chars")).optional(),
      instantPayment: z.boolean().optional(),
      // PAY by square standing order. An empty periodicity means a one-off
      // payment.
      periodicity: z.union([z.enum(PERIODICITIES), z.literal("")]).optional(),
      standingOrderDay: z
        .string()
        .refine((val) => DIGITS_RE.test(val), t("digitsOnly"))
        .optional(),
      standingOrderLastDate: z
        .string()
        .refine((val) => !val || ISO_DATE_RE.test(val), t("dueDateInvalid"))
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

      addSpaydLengthIssues(data, ctx, t);
      addStandingOrderIssues(data, ctx, t);

      if (data.bic && !BIC_RE.test(data.bic)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t("bicInvalid"),
          path: ["bic"],
        });
      }

      if (data.amount > 999_999_999.99) {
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
