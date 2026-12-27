import { DAILY_LIMIT, MINUTE_LIMIT } from "@/lib/api/rate-limiter";

export const apiDocs = {
  name: "QR Platby API",
  description:
    "Generate PAY by square, SPAYD (Czech), and EPC (EU SEPA) QR codes for bank payments. Returns base64 PNG or SVG string.",
  endpoint: "https://qr-platby.com/api/v1/qr",
  method: "POST",
  headers: {
    "Content-Type": "application/json",
  },
  request: {
    required: {
      iban: {
        type: "string",
        description: "IBAN of the recipient (e.g. SK3112000000198742637541)",
      },
    },
    optional: {
      amount: {
        type: "number",
        description: "Payment amount (0.01 – 999999999.99)",
      },
      currency: {
        type: "string",
        enum: ["EUR", "CZK"],
        default: "EUR",
      },
      variableSymbol: {
        type: "string",
        description: "Up to 10 digits",
      },
      specificSymbol: {
        type: "string",
        description: "Up to 10 digits",
      },
      constantSymbol: {
        type: "string",
        description: "Up to 4 digits",
      },
      recipientName: {
        type: "string",
        description:
          "Payee name, up to 70 characters (cut to 35 for spayd). Use the exact account holder name. Required for epc. Expected for bysquare: Slovak banks verify it against the IBAN, and a code without it returns a warning.",
      },
      paymentNote: {
        type: "string",
        description: "Up to 140 characters (cut to 60 for spayd)",
      },
      bic: {
        type: "string",
        description:
          "BIC/SWIFT code (8 or 11 characters). Supported by all formats.",
      },
      paymentDueDate: {
        type: "string",
        description:
          "Payment due date in YYYY-MM-DD format. Supported by bysquare and spayd only.",
      },
      invoiceId: {
        type: "string",
        description: "Invoice number, up to 10 characters. bysquare only.",
      },
      spaydReference: {
        type: "string",
        description:
          "SPAYD recipient reference (RF), up to 16 digits. spayd only.",
      },
      purposeCode: {
        type: "string",
        description:
          "SEPA purpose code (AT-44), up to 4 characters (e.g. GDDS). epc only.",
      },
      instantPayment: {
        type: "boolean",
        description:
          "Request an instant payment (SPAYD PT:IP) where the payer's bank supports it. spayd only.",
      },
      paymentFormat: {
        type: "string",
        enum: ["bysquare", "spayd", "epc"],
        default: "bysquare",
        description:
          "Payment QR format. bysquare for Slovak banks, spayd for Czech banks, epc for EU SEPA payments. A field sent for a format that doesn't support it is rejected: EPC does not support variableSymbol, specificSymbol, constantSymbol, paymentDueDate, invoiceId, or spaydReference; invoiceId is bysquare-only; spaydReference and instantPayment are spayd-only; purposeCode is epc-only.",
      },
      format: {
        type: "string",
        enum: ["png", "svg"],
        default: "png",
        description: "png returns base64 data URI, svg returns SVG markup",
      },
      size: {
        type: "integer",
        default: 300,
        description:
          "QR code size in pixels (100–1000). Applies to png width/height and svg intrinsic width/height.",
      },
      darkColor: {
        type: "string",
        description:
          "Foreground color as hex (#RRGGBB or #RRGGBBAA). Default #000000.",
      },
      lightColor: {
        type: "string",
        description:
          "Background color as hex (#RRGGBB or #RRGGBBAA). Default #ffffff. Use #FFFFFF00 for transparent background.",
      },
      margin: {
        type: "integer",
        default: 2,
        description:
          "Quiet zone width in QR modules (0–10). Reducing below 2 may hurt scanner reliability.",
      },
      errorCorrectionLevel: {
        type: "string",
        enum: ["L", "M", "Q", "H"],
        description:
          "Override the auto-derived error correction level (L=7%, M=15%, Q=25%, H=30% recovery). Only set this if you know what you're doing — payload may not fit at lower levels.",
      },
    },
  },
  response: {
    success: {
      success: true,
      data: "base64 data URI (png) or SVG string (svg)",
      format: "png | svg",
      iban: "normalized IBAN",
      amount: "echoed back if provided",
      currency: "EUR",
      warnings:
        "Array of non-fatal notes (optional), e.g. recipientName missing for bysquare",
    },
    error: {
      success: false,
      error: {
        code: "VALIDATION_ERROR | RATE_LIMIT | INTERNAL_ERROR",
        message: "Human-readable error description",
        issues: "Array of { path, message } for validation errors (optional)",
        field: "Name of the field that caused the error (optional)",
        hint: "Actionable suggestion to fix the error (optional)",
        docs: "Link to API documentation (optional)",
        example: "Example of a correct request body (optional)",
      },
    },
  },
  rateLimitHeaders: {
    "X-RateLimit-Limit":
      "Requests allowed in the window closest to its limit (per minute or per day)",
    "X-RateLimit-Remaining": "Requests left in the same window",
    "X-RateLimit-Reset": "Unix time in seconds when that window ends",
    "Retry-After": "Seconds until that window ends (429 only)",
  },
  rateLimits: {
    perMinute: MINUTE_LIMIT,
    perDay: DAILY_LIMIT,
  },
  example: {
    curl: `curl -X POST https://qr-platby.com/api/v1/qr \\
  -H "Content-Type: application/json" \\
  -d '{"iban":"SK3112000000198742637541","amount":25.50,"variableSymbol":"2024001","recipientName":"Ján Novák"}'`,
    curlSpayd: `curl -X POST https://qr-platby.com/api/v1/qr \\
  -H "Content-Type: application/json" \\
  -d '{"iban":"CZ6508000000192000145399","amount":480.50,"currency":"CZK","paymentFormat":"spayd","variableSymbol":"1234567890"}'`,
    curlEpc: `curl -X POST https://qr-platby.com/api/v1/qr \\
  -H "Content-Type: application/json" \\
  -d '{"iban":"DE89370400440532013000","amount":100,"paymentFormat":"epc","recipientName":"Max Mustermann","purposeCode":"GDDS"}'`,
    curlDueDate: `curl -X POST https://qr-platby.com/api/v1/qr \\
  -H "Content-Type: application/json" \\
  -d '{"iban":"SK3112000000198742637541","amount":25.50,"variableSymbol":"2024001","paymentDueDate":"2026-12-31","invoiceId":"2024001","recipientName":"Ján Novák"}'`,
  },
};
