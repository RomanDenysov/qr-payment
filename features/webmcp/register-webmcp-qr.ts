"use client";

import type { JsonSchemaObject } from "@mcp-b/webmcp-types";
import type { CurrencyCode } from "bysquare/pay";
import { useEffect } from "react";
import { buildColorOption } from "@/features/payment/qr-color";

const TOOL_NAME = "generate_pay_by_square_qr";
const HEX_COLOR_PATTERN = "^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$";

type QrFormat = "bysquare" | "spayd" | "epc";

/** Optional fields and the formats that support them (mirrors the REST API). */
const FIELD_FORMATS: Record<string, QrFormat[]> = {
  variableSymbol: ["bysquare", "spayd"],
  specificSymbol: ["bysquare", "spayd"],
  constantSymbol: ["bysquare", "spayd"],
  paymentDueDate: ["bysquare", "spayd"],
  invoiceId: ["bysquare"],
  spaydReference: ["spayd"],
  purposeCode: ["epc"],
  instantPayment: ["spayd"],
};

const FORMAT_LABELS: Record<QrFormat, string> = {
  bysquare: "PAY by square",
  spayd: "SPAYD",
  epc: "EPC QR",
};

/** Returns an error message if args are invalid for the format, else null. */
function validateArgs(
  args: Record<string, unknown>,
  format: QrFormat,
  currency: string
): string | null {
  if (format === "epc") {
    if (currency !== "EUR") {
      return "EPC format only supports EUR currency";
    }
    if (!(args.recipientName as string | undefined)?.trim()) {
      return "EPC format requires recipientName";
    }
  }

  for (const [field, formats] of Object.entries(FIELD_FORMATS)) {
    if (args[field] && !formats.includes(format)) {
      return `${field} is not supported for ${format} format`;
    }
  }

  return null;
}

function mcpError(message: string) {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify({ error: message }) },
    ],
    isError: true,
  };
}

function mcpResult(data: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
  };
}

interface ToolDeps {
  buildQrPayload: typeof import("@/features/payment/qr-payload").buildQrPayload;
  currencyMap: Record<string, CurrencyCode>;
  defaultCurrency: CurrencyCode;
  electronicFormatIBAN: (iban: string) => string | null;
  isValidIBAN: (iban: string) => boolean;
  QRCode: typeof import("qrcode");
}

async function executeGenerateQr(
  args: Record<string, unknown>,
  deps: ToolDeps
) {
  const cleanIban = deps.electronicFormatIBAN(args.iban as string);
  if (!(cleanIban && deps.isValidIBAN(cleanIban))) {
    return mcpError(`Invalid IBAN: ${args.iban}`);
  }

  const currency = (args.currency as string) || "EUR";
  const currencyCode = deps.currencyMap[currency] ?? deps.defaultCurrency;

  const formatInput = args.format as string | undefined;
  const format =
    formatInput === "spayd" ||
    formatInput === "bysquare" ||
    formatInput === "epc"
      ? formatInput
      : "bysquare";

  const validationError = validateArgs(args, format, currency);
  if (validationError) {
    return mcpError(validationError);
  }

  const { payload, errorCorrectionLevel: derivedEcc } = deps.buildQrPayload(
    {
      format,
      iban: args.iban as string,
      amount: args.amount as number | undefined,
      variableSymbol: args.variableSymbol as string | undefined,
      specificSymbol: args.specificSymbol as string | undefined,
      constantSymbol: args.constantSymbol as string | undefined,
      recipientName: args.recipientName as string | undefined,
      paymentNote: args.paymentNote as string | undefined,
      bic: args.bic as string | undefined,
      paymentDueDate: args.paymentDueDate as string | undefined,
      invoiceId: args.invoiceId as string | undefined,
      spaydReference: args.spaydReference as string | undefined,
      purposeCode: args.purposeCode as string | undefined,
      instantPayment: args.instantPayment === true,
    },
    cleanIban,
    currencyCode
  );

  const eccOverride = args.errorCorrectionLevel as
    | "L"
    | "M"
    | "Q"
    | "H"
    | undefined;
  const margin = (args.margin as number | undefined) ?? 2;
  const color = buildColorOption(
    args.darkColor as string | undefined,
    args.lightColor as string | undefined
  );

  const dataUrl = await deps.QRCode.toDataURL(payload, {
    width: 400,
    margin,
    errorCorrectionLevel: eccOverride ?? derivedEcc,
    ...(color && { color }),
  });

  return mcpResult({
    qrDataUrl: dataUrl,
    iban: cleanIban,
    amount: args.amount ?? null,
    currency,
    format: FORMAT_LABELS[format],
    ...(format === "bysquare" &&
      !(args.recipientName as string | undefined)?.trim() && {
        warning:
          "recipientName is missing. Slovak banks verify the payee name, so the payer will have to type it in after scanning.",
      }),
  });
}

export function useWebMcpQr() {
  useEffect(() => {
    async function register() {
      if (!navigator.modelContext) {
        return;
      }

      await import("@mcp-b/global");

      if (!navigator.modelContext) {
        return;
      }

      const { electronicFormatIBAN, isValidIBAN } = await import("ibantools");
      const { buildQrPayload } = await import("@/features/payment/qr-payload");
      const { CurrencyCode: currencyCodes } = await import("bysquare/pay");
      const QRCode = (await import("qrcode")).default;

      const deps: ToolDeps = {
        electronicFormatIBAN,
        isValidIBAN,
        buildQrPayload,
        currencyMap: { EUR: currencyCodes.EUR, CZK: currencyCodes.CZK },
        defaultCurrency: currencyCodes.EUR,
        QRCode,
      };

      const inputSchema = {
        type: "object",
        properties: {
          iban: {
            type: "string",
            description:
              "IBAN bank account number (e.g. SK3112000000198742637541)",
          },
          amount: {
            type: "number",
            description: "Payment amount (0.01 - 999999999.99)",
          },
          currency: {
            type: "string",
            enum: ["EUR", "CZK"],
            description: "Currency code. Default: EUR",
          },
          format: {
            type: "string",
            enum: ["bysquare", "spayd", "epc"],
            description:
              "Payment format. 'bysquare' for Slovak banks, 'spayd' for Czech banks, 'epc' for EU SEPA. Default: bysquare",
          },
          variableSymbol: {
            type: "string",
            description: "Variable symbol (up to 10 digits)",
          },
          specificSymbol: {
            type: "string",
            description: "Specific symbol (up to 10 digits)",
          },
          constantSymbol: {
            type: "string",
            description: "Constant symbol (up to 4 digits)",
          },
          recipientName: {
            type: "string",
            description: "Recipient name (max 70 characters)",
          },
          paymentNote: {
            type: "string",
            description: "Payment note / reference (max 140 characters)",
          },
          bic: {
            type: "string",
            description: "BIC/SWIFT code (8 or 11 chars). All formats.",
          },
          paymentDueDate: {
            type: "string",
            description: "Due date YYYY-MM-DD. bysquare and spayd only.",
          },
          invoiceId: {
            type: "string",
            description: "Invoice number, up to 10 chars. bysquare only.",
          },
          spaydReference: {
            type: "string",
            description: "SPAYD reference (RF), up to 16 digits. spayd only.",
          },
          purposeCode: {
            type: "string",
            description:
              "SEPA purpose code (e.g. GDDS), up to 4 chars. epc only.",
          },
          instantPayment: {
            type: "boolean",
            description:
              "Request an instant payment where supported. spayd only.",
          },
          darkColor: {
            type: "string",
            pattern: HEX_COLOR_PATTERN,
            description:
              "Foreground hex color #RRGGBB or #RRGGBBAA (default: #000000)",
          },
          lightColor: {
            type: "string",
            pattern: HEX_COLOR_PATTERN,
            description:
              "Background hex color #RRGGBB or #RRGGBBAA (default: #ffffff; use #FFFFFF00 for transparent)",
          },
          margin: {
            type: "integer",
            minimum: 0,
            maximum: 10,
            description: "Quiet zone width in QR modules, 0-10 (default: 2)",
          },
          errorCorrectionLevel: {
            type: "string",
            enum: ["L", "M", "Q", "H"],
            description:
              "Override auto-derived ECC: L=7%, M=15%, Q=25%, H=30% recovery",
          },
        },
        required: ["iban"],
      } as const satisfies JsonSchemaObject;

      navigator.modelContext.registerTool({
        name: TOOL_NAME,
        description:
          "Generate a PAY by square, SPAYD, or EPC QR code for bank payments. Returns a PNG data URL scannable by banking apps.",
        inputSchema,
        execute: async (args) => {
          try {
            return await executeGenerateQr(args, deps);
          } catch (error) {
            return mcpError(
              error instanceof Error ? error.message : "QR generation failed"
            );
          }
        },
      });
    }

    // WebMCP not available in most browsers — ignore silently
    register().catch(() => undefined);

    return () => {
      navigator.modelContext?.unregisterTool(TOOL_NAME);
    };
  }, []);
}
