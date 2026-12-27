import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { countrySpecs, ValidationErrorsIBAN, validateIBAN } from "ibantools";
import { z } from "zod";

const API_BASE = "https://qr-platby.com";
const REQUEST_TIMEOUT_MS = 15_000;
const DATA_URI_PREFIX = /^data:image\/png;base64,/u;
const SEPARATORS = /[\s-]/gu;
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/u;

/** The parts of the API's answer the tool reads. */
const apiResponseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    data: z.string(),
    format: z.enum(["png", "svg"]),
    iban: z.string(),
    amount: z.number().optional(),
    currency: z.string(),
    warnings: z.array(z.string()).optional(),
  }),
  z.object({
    success: z.literal(false),
    error: z.object({
      message: z.string(),
      issues: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional(),
    }),
  }),
]);

type ApiResponse = z.infer<typeof apiResponseSchema>;

const FORMATS_INFO = `## Supported QR Payment Formats

### PAY by square (bysquare)
- **Country**: Slovakia
- **Currency**: EUR
- **IBAN prefix**: SK
- **Features**: Variable symbol (VS), Specific symbol (SS), Constant symbol (KS), recipient name, payment note, BIC, due date (paymentDueDate), invoice number (invoiceId)
- **API parameter**: \`"paymentFormat": "bysquare"\` (default)

### SPAYD / QR Platba (spayd)
- **Country**: Czech Republic
- **Currency**: CZK
- **IBAN prefix**: CZ
- **Features**: Variable symbol (VS), Specific symbol (SS), Constant symbol (KS), recipient name, payment note, BIC, due date (paymentDueDate), recipient reference (spaydReference), instant payment request (instantPayment)
- **API parameter**: \`"paymentFormat": "spayd"\`

### EPC QR (European SEPA)
- **Country**: All SEPA countries
- **Currency**: EUR only
- **Features**: BIC/SWIFT, recipient name (required), payment reference (paymentNote), purpose code (purposeCode)
- **API parameter**: \`"paymentFormat": "epc"\`
- **Note**: Requires recipient name, EUR currency. Does NOT support variable/specific/constant symbols, paymentDueDate, invoiceId, or spaydReference.

## Format Selection Guide
- Slovak IBAN (SK...) -> Use bysquare with EUR
- Czech IBAN (CZ...) -> Use spayd with CZK
- Other SEPA IBAN -> Use epc with EUR
- IBAN from outside SEPA -> None of these formats applies`;

/** Agents often send "" for a field they leave out. */
function buildRequestBody(
  params: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== ""
    )
  );
}

function formatIssues(
  issues: Array<{ path: string; message: string }>
): string {
  return issues.map((i) => `  - ${i.path}: ${i.message}`).join("\n");
}

function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text }],
    isError: true,
  };
}

async function fetchQr(
  body: Record<string, unknown>
): Promise<{ error: string } | { result: ApiResponse }> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(`${API_BASE}/api/v1/qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // The time limit covers reading the body too. Not JSON: reported below.
    payload = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) {
        return null;
      }
      throw error;
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return {
        error: `The API did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds. Try again later.`,
      };
    }
    return {
      error: `Network error: ${error instanceof Error ? error.message : "Failed to reach API"}`,
    };
  }

  const parsed = apiResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      error: `API error (HTTP ${response.status}): Invalid response from server`,
    };
  }
  return { result: parsed.data };
}

const countrySpec = (country: string) =>
  Object.hasOwn(countrySpecs, country) ? countrySpecs[country] : undefined;

/** Why the IBAN is wrong, or null when it is valid. */
function ibanProblem(iban: string): string | null {
  const { errorCodes, valid } = validateIBAN(iban);
  if (valid) {
    return null;
  }
  const country = iban.slice(0, 2);
  const length = countrySpec(country)?.chars;
  if (!length) {
    return `"${country}" is not a country that uses IBAN.`;
  }
  if (errorCodes.includes(ValidationErrorsIBAN.WrongBBANLength)) {
    return `An IBAN from ${country} has ${length} characters, this one has ${iban.length}.`;
  }
  if (
    errorCodes.includes(ValidationErrorsIBAN.WrongBBANFormat) ||
    errorCodes.includes(ValidationErrorsIBAN.ChecksumNotNumber)
  ) {
    return `The characters do not match the format of an IBAN from ${country}.`;
  }
  return "The check digits do not match, so there is a typo in the number.";
}

function getSuggestion(country: string): string {
  if (country === "SK") {
    return "Country: Slovakia\nRecommended format: bysquare (PAY by square)\nRecommended currency: EUR\nAPI available: Yes";
  }
  if (country === "CZ") {
    return "Country: Czech Republic\nRecommended format: spayd (QR Platba)\nRecommended currency: CZK\nAPI available: Yes";
  }
  if (countrySpec(country)?.SEPA) {
    return `Country code: ${country}\nRecommended format: epc (EPC QR - European SEPA)\nRecommended currency: EUR\nAPI available: Yes - use paymentFormat: "epc" with recipientName (required)`;
  }
  return `Country code: ${country}\nRecommended format: none. ${country} is outside SEPA, so banks can't pay this IBAN from an EPC QR code, and bysquare and spayd are for Slovak and Czech banks.`;
}

export function registerTools(server: McpServer) {
  server.registerTool(
    "generate_qr",
    {
      description:
        "Generate a payment QR code. Use bysquare for Slovak IBANs (EUR), spayd for Czech IBANs (CZK), epc for other SEPA IBANs (EUR). Returns a PNG image or SVG markup.",
      inputSchema: {
        iban: z
          .string()
          .describe("Recipient IBAN (e.g. SK3112000000198742637541)"),
        amount: z
          .number()
          .min(0.01)
          .max(999_999_999.99)
          .optional()
          .describe("Payment amount"),
        currency: z
          .enum(["EUR", "CZK"])
          .optional()
          .describe("Currency code (default: EUR)"),
        variableSymbol: z
          .string()
          .max(10)
          .optional()
          .describe("Variable symbol, up to 10 digits"),
        specificSymbol: z
          .string()
          .max(10)
          .optional()
          .describe("Specific symbol, up to 10 digits"),
        constantSymbol: z
          .string()
          .max(4)
          .optional()
          .describe("Constant symbol, up to 4 digits"),
        recipientName: z.string().max(70).optional().describe("Recipient name"),
        paymentNote: z.string().max(140).optional().describe("Payment note"),
        bic: z
          .string()
          .optional()
          .describe("BIC/SWIFT code (8 or 11 chars). All formats."),
        paymentDueDate: z
          .string()
          .optional()
          .describe("Due date YYYY-MM-DD. bysquare and spayd only."),
        invoiceId: z
          .string()
          .max(10)
          .optional()
          .describe("Invoice number, up to 10 chars. bysquare only."),
        spaydReference: z
          .string()
          .max(16)
          .optional()
          .describe("SPAYD reference (RF), up to 16 digits. spayd only."),
        purposeCode: z
          .string()
          .max(4)
          .optional()
          .describe("SEPA purpose code (e.g. GDDS), up to 4 chars. epc only."),
        instantPayment: z
          .boolean()
          .optional()
          .describe("Request an instant payment where supported. spayd only."),
        paymentFormat: z
          .enum(["bysquare", "spayd", "epc"])
          .optional()
          .describe(
            "QR format: bysquare (Slovak), spayd (Czech), or epc (EU SEPA)"
          ),
        format: z
          .enum(["png", "svg"])
          .optional()
          .describe("Output format (default: png)"),
        size: z
          .number()
          .int()
          .min(100)
          .max(1000)
          .optional()
          .describe("QR size in pixels (default: 300)"),
        darkColor: z
          .string()
          .regex(HEX_COLOR_RE)
          .optional()
          .describe(
            "Foreground hex color #RRGGBB or #RRGGBBAA (default #000000)"
          ),
        lightColor: z
          .string()
          .regex(HEX_COLOR_RE)
          .optional()
          .describe(
            "Background hex color #RRGGBB or #RRGGBBAA (default #ffffff; use #FFFFFF00 for transparent)"
          ),
        margin: z
          .number()
          .int()
          .min(0)
          .max(10)
          .optional()
          .describe("Quiet zone width in QR modules, 0-10 (default: 2)"),
        errorCorrectionLevel: z
          .enum(["L", "M", "Q", "H"])
          .optional()
          .describe("Override auto-derived ECC: L=7%, M=15%, Q=25%, H=30%"),
      },
    },
    async (params) => {
      const body = buildRequestBody(params);

      const fetched = await fetchQr(body);
      if ("error" in fetched) {
        return errorResult(fetched.error);
      }
      const { result } = fetched;

      if (!result.success) {
        const issuesText = result.error.issues
          ? `\n${formatIssues(result.error.issues)}`
          : "";
        return errorResult(`Error: ${result.error.message}${issuesText}`);
      }

      const summary = `QR code generated successfully.\nIBAN: ${result.iban}\nAmount: ${result.amount ?? "not specified"}\nCurrency: ${result.currency}\nFormat: ${result.format}${(result.warnings ?? []).map((warning) => `\nWarning: ${warning}`).join("")}`;

      if (result.format === "svg") {
        return {
          content: [
            { type: "text" as const, text: summary },
            { type: "text" as const, text: result.data },
          ],
        };
      }

      return {
        content: [
          { type: "text" as const, text: summary },
          {
            type: "image" as const,
            data: result.data.replace(DATA_URI_PREFIX, ""),
            mimeType: "image/png",
          },
        ],
      };
    }
  );

  server.registerTool(
    "get_formats",
    {
      description:
        "Get information about supported QR payment formats and when to use each one.",
    },
    () => ({
      content: [{ type: "text" as const, text: FORMATS_INFO }],
    })
  );

  server.registerTool(
    "validate_iban",
    {
      description:
        "Validate an IBAN (country, length, check digits) and suggest the best QR payment format for its country.",
      inputSchema: { iban: z.string().describe("IBAN to validate") },
    },
    ({ iban }) => {
      const cleaned = iban.replace(SEPARATORS, "").toUpperCase();
      const problem = ibanProblem(cleaned);
      if (problem) {
        return errorResult(`Invalid IBAN: "${iban}"\n\n${problem}`);
      }
      return {
        content: [
          {
            type: "text" as const,
            text: `IBAN: ${cleaned}\nValid: Yes\n\n${getSuggestion(cleaned.slice(0, 2))}`,
          },
        ],
      };
    }
  );
}
