// zod/mini, because the form ships with the homepage: the full library brings
// every error locale along, about 65 KB gzipped more.
import * as z from "zod/mini";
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

// Zod otherwise tries `new Function` once, which the pages' CSP reports.
z.config({ jitless: true });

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
  ctx: z.core.$RefinementCtx,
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
        code: "custom",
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
      code: "custom",
      message: t("standingOrderLastDateBeforeFirst"),
      path: ["standingOrderLastDate"],
    });
  }
}

function addSpaydLengthIssues(
  data: { format: string; recipientName?: string; paymentNote?: string },
  ctx: z.core.$RefinementCtx,
  t: (key: string) => string
) {
  if (data.format !== "spayd") {
    return;
  }
  for (const [field, max, key] of SPAYD_LENGTH_LIMITS) {
    if ((data[field]?.length ?? 0) > max) {
      ctx.addIssue({
        code: "custom",
        message: t(key),
        path: [field],
      });
    }
  }
}

/** EPC turns the texts into plain ASCII: what is left must still say something and fit. */
function addEpcTextIssues(
  data: { format: string; recipientName?: string; paymentNote?: string },
  ctx: z.core.$RefinementCtx,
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
        code: "custom",
        message: t(problem === "tooLong" ? tooLongKey : "epcLatinOnly"),
        path: [field],
      });
    }
  }
}

export function createPaymentFormSchema(t: (key: string) => string) {
  const digits = z.refine<string>(isDigits, t("digitsOnly"));
  const emptyOrDate = z.refine<string>(
    (val) => !val || isIsoDate(val),
    t("dueDateInvalid")
  );
  const text = (field: keyof typeof MAX_LENGTH, tooLong: string) =>
    z.string().check(z.maxLength(MAX_LENGTH[field], t(tooLong)));

  return z
    .object({
      format: z.enum(["bysquare", "epc", "spayd"]),
      currency: z.optional(z.enum(["EUR", "CZK"])),
      iban: z.string().check(
        z.minLength(1, t("ibanRequired")),
        z.refine((val) => parseIban(val) !== null, t("ibanInvalid"))
      ),
      // 0 is an empty field: the payer fills the amount in.
      amount: z.number().check(
        z.gte(0, t("amountMin")),
        z.refine((val) => val === 0 || roundToCents(val) > 0, t("amountMin"))
      ),
      variableSymbol: z.optional(
        text("variableSymbol", "max10chars").check(digits)
      ),
      specificSymbol: z.optional(
        text("specificSymbol", "max10chars").check(digits)
      ),
      constantSymbol: z.optional(
        text("constantSymbol", "max4chars").check(digits)
      ),
      recipientName: z.optional(text("recipientName", "max70chars")),
      paymentNote: z.optional(text("paymentNote", "max140chars")),
      bic: z.optional(
        z
          .string()
          .check(
            z.refine(
              (val) => normalizeBic(val).length <= MAX_LENGTH.bic,
              t("max11chars")
            )
          )
      ),
      paymentDueDate: z.optional(z.string().check(emptyOrDate)),
      invoiceId: z.optional(text("invoiceId", "max10chars")),
      spaydReference: z.optional(
        text("spaydReference", "max16chars").check(digits)
      ),
      purposeCode: z.optional(text("purposeCode", "max4chars")),
      instantPayment: z.optional(z.boolean()),
      // PAY by square standing order. An empty periodicity means a one-off
      // payment.
      periodicity: z.optional(z.union([z.enum(PERIODICITIES), z.literal("")])),
      standingOrderDay: z.optional(z.string().check(digits)),
      standingOrderLastDate: z.optional(z.string().check(emptyOrDate)),
    })
    .check(
      z.superRefine((data, ctx) => {
        if (data.format === "epc" && data.currency !== "EUR") {
          ctx.addIssue({
            code: "custom",
            message: t("epcEurOnly"),
            path: ["currency"],
          });
        }

        // EPC needs the name by spec. PAY by square needs it since spec 1.2.0
        // (October 2025): Slovak banks verify the payee name against the IBAN.
        if (data.format !== "spayd" && !data.recipientName?.trim()) {
          ctx.addIssue({
            code: "custom",
            message: t("recipientRequired"),
            path: ["recipientName"],
          });
        }

        addEpcTextIssues(data, ctx, t);
        addSpaydLengthIssues(data, ctx, t);
        addStandingOrderIssues(data, ctx, t);

        if (data.bic?.trim() && !isBic(data.bic)) {
          ctx.addIssue({
            code: "custom",
            message: t("bicInvalid"),
            path: ["bic"],
          });
        }

        if (data.amount > MAX_AMOUNT) {
          ctx.addIssue({
            code: "custom",
            message:
              data.format === "epc"
                ? t("epcMaxAmount")
                : t("bysquareMaxAmount"),
            path: ["amount"],
          });
        }
      })
    );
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
