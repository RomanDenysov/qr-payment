// OpenAPI spec: public/openapi.json — keep schemas in sync
import z from "zod";
import {
  BIC_RE,
  epcTextProblem,
  HEX_COLOR_RE,
  isDigits,
  isIsoDate,
  MAX_AMOUNT,
  MAX_LENGTH,
  MIN_AMOUNT,
  unsupportedFields,
} from "@/features/payment/field-rules";
import { parseIban } from "@/features/payment/parse-iban";

/** EPC carries plain ASCII, so the texts are checked as they will be encoded. */
function addEpcTextIssues(
  data: { paymentNote?: string; recipientName?: string },
  ctx: z.RefinementCtx
) {
  const addIssue = (field: string, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [field] });

  if (data.recipientName?.trim()) {
    const problem = epcTextProblem(data.recipientName, "recipientName");
    if (problem === "unreadable") {
      addIssue(
        "recipientName",
        "EPC format requires a recipient name in Latin letters"
      );
    } else if (problem === "tooLong") {
      addIssue(
        "recipientName",
        "Recipient name must be at most 70 characters once converted to ASCII for EPC (ä becomes ae)"
      );
    }
  } else {
    addIssue("recipientName", "EPC format requires recipient name");
  }

  if (
    data.paymentNote &&
    epcTextProblem(data.paymentNote, "paymentNote") === "tooLong"
  ) {
    addIssue(
      "paymentNote",
      "Payment note must be at most 140 characters once converted to ASCII for EPC (ä becomes ae)"
    );
  }
}

export const qrRequestSchema = z
  .object({
    iban: z
      .string({ error: "IBAN is required" })
      .min(1, "IBAN is required")
      .refine((val) => parseIban(val) !== null, "Invalid IBAN"),
    // More than two decimals are accepted (float noise) and rounded in the QR.
    amount: z
      .number()
      .min(MIN_AMOUNT, "Amount must be at least 0.01")
      .max(MAX_AMOUNT, "Amount exceeds maximum")
      .optional(),
    currency: z.enum(["EUR", "CZK"]).default("EUR"),
    variableSymbol: z
      .string()
      .max(
        MAX_LENGTH.variableSymbol,
        "Variable symbol must be at most 10 characters"
      )
      .refine(isDigits, "Variable symbol must be digits only")
      .optional(),
    specificSymbol: z
      .string()
      .max(
        MAX_LENGTH.specificSymbol,
        "Specific symbol must be at most 10 characters"
      )
      .refine(isDigits, "Specific symbol must be digits only")
      .optional(),
    constantSymbol: z
      .string()
      .max(
        MAX_LENGTH.constantSymbol,
        "Constant symbol must be at most 4 characters"
      )
      .refine(isDigits, "Constant symbol must be digits only")
      .optional(),
    recipientName: z
      .string()
      .max(
        MAX_LENGTH.recipientName,
        "Recipient name must be at most 70 characters"
      )
      .optional(),
    paymentNote: z
      .string()
      .max(
        MAX_LENGTH.paymentNote,
        "Payment note must be at most 140 characters"
      )
      .optional(),
    bic: z.string().regex(BIC_RE, "BIC must be 8 or 11 characters").optional(),
    paymentDueDate: z
      .string()
      .refine(isIsoDate, "Payment due date must be in YYYY-MM-DD format")
      .optional(),
    invoiceId: z
      .string()
      .max(MAX_LENGTH.invoiceId, "Invoice ID must be at most 10 characters")
      .optional(),
    spaydReference: z
      .string()
      .max(
        MAX_LENGTH.spaydReference,
        "SPAYD reference must be at most 16 characters"
      )
      .refine(isDigits, "SPAYD reference must be digits only")
      .optional(),
    purposeCode: z
      .string()
      .max(MAX_LENGTH.purposeCode, "Purpose code must be at most 4 characters")
      .optional(),
    instantPayment: z.boolean().optional(),
    format: z.enum(["png", "svg"]).default("png"),
    size: z
      .number()
      .int("Size must be an integer")
      .min(100, "Size must be at least 100px")
      .max(1000, "Size must be at most 1000px")
      .default(300),
    paymentFormat: z.enum(["bysquare", "spayd", "epc"]).default("bysquare"),
    darkColor: z
      .string()
      .regex(HEX_COLOR_RE, "Must be a hex color (#RRGGBB or #RRGGBBAA)")
      .optional(),
    lightColor: z
      .string()
      .regex(HEX_COLOR_RE, "Must be a hex color (#RRGGBB or #RRGGBBAA)")
      .optional(),
    margin: z
      .number()
      .int("Margin must be an integer")
      .min(0, "Margin must be at least 0")
      .max(10, "Margin must be at most 10")
      .optional(),
    errorCorrectionLevel: z.enum(["L", "M", "Q", "H"]).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentFormat === "epc") {
      if (data.currency !== "EUR") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "EPC format only supports EUR currency",
          path: ["currency"],
        });
      }
      addEpcTextIssues(data, ctx);
    }

    for (const field of unsupportedFields(data, data.paymentFormat)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${field} is not supported for ${data.paymentFormat} format`,
        path: [field],
      });
    }
  });

export type QrRequest = z.infer<typeof qrRequestSchema>;

export interface QrGenerationResponse {
  amount?: number;
  currency: "EUR" | "CZK";
  data: string;
  format: "png" | "svg";
  iban: string;
  success: true;
  /** Non-fatal notes about the generated code, e.g. a missing payee name. */
  warnings?: string[];
}

export type QrErrorCode = "VALIDATION_ERROR" | "RATE_LIMIT" | "INTERNAL_ERROR";

export interface QrErrorResponse {
  error: {
    code: QrErrorCode;
    message: string;
    issues?: Array<{ path: string; message: string }>;
    field?: string;
    hint?: string;
    docs?: string;
    example?: Record<string, unknown>;
  };
  success: false;
}
