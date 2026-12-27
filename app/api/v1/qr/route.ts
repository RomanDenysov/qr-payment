import { track } from "@vercel/analytics/server";
import type { CurrencyCode } from "bysquare/pay";
import { electronicFormatIBAN } from "ibantools";
import type { NextRequest } from "next/server";
import { after, NextResponse } from "next/server";
import { EpcPayloadTooLargeError } from "@/features/payment/epc-encoder";
import { roundToCents } from "@/features/payment/field-rules";
import { InvalidIBANError } from "@/features/payment/qr-generator";
import { generatePaymentQRServer } from "@/features/payment/qr-generator.server";
import { SpaydPayloadTooLargeError } from "@/features/payment/spayd-encoder";
import { CORS_HEADERS, corsOptions } from "@/lib/api/cors";
import { apiDocs } from "@/lib/api/qr-docs";
import type {
  QrErrorResponse,
  QrGenerationResponse,
} from "@/lib/api/qr-schema";
import { qrRequestSchema } from "@/lib/api/qr-schema";
import type { RateLimitResult } from "@/lib/api/rate-limiter";
import {
  checkRateLimit,
  DAILY_LIMIT,
  getClientIp,
  MINUTE_LIMIT,
} from "@/lib/api/rate-limiter";
import { incrementApiStats } from "@/lib/api/stats";

export const runtime = "nodejs";

const MISSING_PAYEE_NAME_WARNING =
  "recipientName is missing. Slovak banks verify the payee name since October 2025, so the payer will have to type it in after scanning. Send the exact account holder name.";

/**
 * A PAY by square code without a payee name is still generated, with a
 * warning. Rejecting it would break clients that send only an IBAN.
 */
function payeeNameWarning(
  paymentFormat: string,
  recipientName: string | undefined
): { warnings?: string[] } {
  if (paymentFormat !== "bysquare" || recipientName?.trim()) {
    return {};
  }
  return { warnings: [MISSING_PAYEE_NAME_WARNING] };
}

const DOCS_URL = "https://qr-platby.com/en/docs";

/** All three describe one window: the one the caller will run out of first. */
function rateLimitHeaders({ limit, remaining, resetAt }: RateLimitResult) {
  return {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(remaining),
    // Unix time in seconds
    "X-RateLimit-Reset": String(Math.ceil(resetAt.getTime() / 1000)),
  };
}

export function GET() {
  return new Response(JSON.stringify(apiDocs, null, 2), {
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

export const OPTIONS = corsOptions;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);

  const rateLimit = await checkRateLimit(ip);
  if (!rateLimit.success) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rateLimit.resetAt.getTime() - Date.now()) / 1000)
    );

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "RATE_LIMIT",
          message: `Rate limit exceeded. Limit is ${MINUTE_LIMIT} requests/minute and ${DAILY_LIMIT} requests/day. Retry after ${retryAfter} seconds.`,
          hint: "The GET endpoint (API docs) and OPTIONS (CORS preflight) are not rate-limited.",
          docs: DOCS_URL,
        },
      } satisfies QrErrorResponse,
      {
        status: 429,
        headers: {
          ...CORS_HEADERS,
          ...rateLimitHeaders(rateLimit),
          "Retry-After": String(retryAfter),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    // Not logged: the parser's message quotes the body, which may hold an IBAN.
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid JSON body. Request body must be valid JSON.",
          hint: "Send a POST request with Content-Type: application/json header and a valid JSON body.",
          docs: DOCS_URL,
          example: {
            iban: "SK3112000000198742637541",
            amount: 25.5,
          },
        },
      } satisfies QrErrorResponse,
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const parsed = qrRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed. Check the issues array for details.",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
          hint: "Required: iban (string). Optional: amount (number), currency (EUR|CZK), variableSymbol, specificSymbol, constantSymbol, recipientName, paymentNote, bic, paymentDueDate (YYYY-MM-DD; bysquare/spayd), invoiceId (bysquare), spaydReference (spayd, digits), purposeCode (epc), instantPayment (boolean; spayd), paymentFormat (bysquare|spayd|epc), format (png|svg), size (100-1000), darkColor (#RRGGBB or #RRGGBBAA), lightColor (#RRGGBB or #RRGGBBAA), margin (0-10), errorCorrectionLevel (L|M|Q|H).",
          docs: DOCS_URL,
          example: {
            iban: "SK3112000000198742637541",
            amount: 25.5,
            variableSymbol: "2024001",
          },
        },
      } satisfies QrErrorResponse,
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const {
    format,
    size,
    currency,
    paymentFormat,
    darkColor,
    lightColor,
    margin,
    errorCorrectionLevel,
    ...paymentData
  } = parsed.data;

  try {
    const data = await generatePaymentQRServer(
      {
        ...paymentData,
        format: paymentFormat,
        currency: currency as CurrencyCode,
      },
      { format, size, darkColor, lightColor, margin, errorCorrectionLevel }
    );

    track("api_qr_generated", {
      format,
      payment_format: paymentFormat,
      has_amount: paymentData.amount != null,
    }).catch((err) => {
      console.warn("[api/v1/qr] Analytics tracking failed:", err);
    });

    after(() => incrementApiStats());

    return NextResponse.json(
      {
        success: true,
        data,
        format,
        iban: electronicFormatIBAN(paymentData.iban) ?? paymentData.iban,
        ...(paymentData.amount != null && {
          // As the code carries it, not as sent (1.005 is encoded as 1.01).
          amount: roundToCents(paymentData.amount),
        }),
        currency,
        ...payeeNameWarning(paymentFormat, paymentData.recipientName),
      } satisfies QrGenerationResponse,
      {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          ...rateLimitHeaders(rateLimit),
        },
      }
    );
  } catch (error) {
    if (error instanceof InvalidIBANError) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: error.message,
            field: "iban",
            hint: "IBAN must start with a 2-letter country code followed by 2 check digits and up to 30 alphanumeric characters.",
            docs: DOCS_URL,
            example: { iban: "SK3112000000198742637541" },
          },
        } satisfies QrErrorResponse,
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (error instanceof SpaydPayloadTooLargeError) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: error.message,
            hint: "Reduce the length of paymentNote or recipientName to fit within SPAYD limits.",
            docs: DOCS_URL,
          },
        } satisfies QrErrorResponse,
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (error instanceof EpcPayloadTooLargeError) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: error.message,
            hint: "Reduce the length of recipientName or paymentNote to fit within EPC limits (331 bytes max).",
            docs: DOCS_URL,
          },
        } satisfies QrErrorResponse,
        { status: 400, headers: CORS_HEADERS }
      );
    }

    console.error("[api/v1/qr] QR generation failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "QR code generation failed",
          docs: DOCS_URL,
        },
      } satisfies QrErrorResponse,
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
