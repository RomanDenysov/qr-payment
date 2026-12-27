import type * as z from "zod/mini";
import { currencyForFormat } from "@/features/payment/draft";
import type { PaymentFormat } from "@/features/payment/format";
import type { Currency, PaymentFormData } from "@/features/payment/schema";
import type { AmountProblem } from "./parse-amount";
import { parseAmount, parseCurrency } from "./parse-amount";

export interface CsvRow {
  /** 0 when the cell is empty: the payer fills it in. */
  amount: number;
  bic?: string;
  constantSymbol?: string;
  currency: Currency;
  format: PaymentFormat;
  iban: string;
  paymentNote?: string;
  recipientName?: string;
  rowNumber: number;
  specificSymbol?: string;
  variableSymbol?: string;
}

export interface ParsedRow {
  errors: string[];
  /** The amount and currency as the file has them, to show next to an error. */
  rawAmount: string;
  row: CsvRow;
  valid: boolean;
}

type CsvErrorVariant =
  | { code: "empty"; params?: undefined }
  | { code: "tooManyRows"; params: { max: number; count: number } }
  | { code: "readError"; params: { error: string } };

export type CsvErrorCode = CsvErrorVariant["code"];

export class CsvValidationError extends Error {
  code: CsvErrorCode;
  params?: Record<string, string | number>;

  constructor(variant: CsvErrorVariant) {
    super(variant.code);
    this.code = variant.code;
    this.params = variant.params;
  }
}

const MAX_ROWS = 100;

const AMOUNT_MESSAGE_KEYS = {
  ambiguous: "amountAmbiguous",
  notPositive: "amountMin",
  tooManyDecimals: "amountDecimals",
  unreadable: "amountUnreadable",
} as const satisfies Record<AmountProblem, string>;

const DELIMITERS = [",", ";", "\t", "|"] as const;
const SYMBOL_COLUMNS = ["variablesymbol", "specificsymbol", "constantsymbol"];
const HEADER_NOISE_RE = /[\s_\-\uFEFF]/gu;
const FIRST_LINE_RE = /^\s*[^\r\n]*/u;

/** Cells by column. Papa Parse puts cells beyond the header under `__parsed_extra`. */
type RawRow = Record<string, string | undefined> & {
  __parsed_extra?: unknown;
};

/** "Variable Symbol", "variable_symbol" and "variableSymbol" are one column. */
function normalizeHeader(header: string): string {
  return header.replace(HEADER_NOISE_RE, "").toLowerCase();
}

function cell(row: RawRow, column: string): string | undefined {
  return row[column]?.trim() || undefined;
}

/**
 * The columns say which format a file is for: `bic` alone means EPC, and
 * `currency` alone SPAYD. But every format can carry a BIC, and EPC has no
 * symbols and only euro, so a file that uses symbols or is all in crowns is
 * never read as EPC, which would drop them.
 */
function detectFormat(headers: string[], rows: RawRow[]): PaymentFormat {
  const hasCurrency = headers.includes("currency");
  if (!headers.includes("bic")) {
    return hasCurrency ? "spayd" : "bysquare";
  }
  const usesSymbols = rows.some((row) =>
    SYMBOL_COLUMNS.some((column) => cell(row, column))
  );
  if (!hasCurrency) {
    return usesSymbols ? "bysquare" : "epc";
  }
  const currencies = rows.flatMap((row) => cell(row, "currency") ?? []);
  const allCrowns =
    currencies.length > 0 &&
    currencies.every((currency) => parseCurrency(currency) === "CZK");
  return usesSymbols || allCrowns ? "spayd" : "epc";
}

/**
 * Taken from the header, where no name contains one. Guessing from the rows
 * would trip over decimal commas in a semicolon file, as Excel saves it here.
 */
function detectDelimiter(text: string): string {
  const [header] = FIRST_LINE_RE.exec(text) ?? [""];
  const count = (delimiter: string) => header.split(delimiter).length;
  return DELIMITERS.reduce((best, delimiter) =>
    count(delimiter) > count(best) ? delimiter : best
  );
}

/** UTF-8, or the Central European code page Excel uses for its plain CSV. */
function decodeText(bytes: ArrayBuffer): string {
  try {
    // Drops a byte order mark.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
}

function readError(error: unknown): CsvValidationError {
  return new CsvValidationError({
    code: "readError",
    params: { error: error instanceof Error ? error.message : String(error) },
  });
}

const WHOLE_RE = /^\d+$/u;
const CENTS_RE = /^\d{1,2}$/u;

/** A row short of its last cells whose "25,50" fell apart into 25 and 50. */
function splitAmount(raw: RawRow, columns: string[]): boolean {
  const next = columns[columns.indexOf("amount") + 1];
  return (
    columns.some((column) => raw[column] === undefined) &&
    WHOLE_RE.test(cell(raw, "amount") ?? "") &&
    CENTS_RE.test((next && cell(raw, next)) ?? "")
  );
}

function parseRow(
  raw: RawRow,
  columns: string[],
  rowNumber: number,
  format: PaymentFormat,
  schema: z.ZodMiniType<PaymentFormData>,
  t: (key: string) => string
): ParsedRow {
  const errors: string[] = [];
  // An unquoted "1,50" in a comma file moves every cell after it, and the
  // amount would read as 1.
  if (raw.__parsed_extra || splitAmount(raw, columns)) {
    errors.push(t("csvExtraColumns"));
  }

  const amountText = cell(raw, "amount") ?? "";
  const parsed = parseAmount(amountText);
  if (!parsed.ok) {
    errors.push(t(AMOUNT_MESSAGE_KEYS[parsed.problem]));
  }

  const currencyText = cell(raw, "currency");
  const columnCurrency = currencyText ? parseCurrency(currencyText) : undefined;
  const amountCurrency = parsed.ok ? parsed.currency : undefined;
  if (columnCurrency === null) {
    errors.push(t("currencyUnsupported"));
  } else if (
    columnCurrency &&
    amountCurrency &&
    columnCurrency !== amountCurrency
  ) {
    errors.push(t("amountCurrencyMismatch"));
  }

  const row: CsvRow = {
    rowNumber,
    iban: cell(raw, "iban") ?? "",
    amount: parsed.ok ? (parsed.amount ?? 0) : 0,
    currency:
      columnCurrency ?? amountCurrency ?? currencyForFormat(format, "EUR"),
    variableSymbol: cell(raw, "variablesymbol"),
    specificSymbol: cell(raw, "specificsymbol"),
    constantSymbol: cell(raw, "constantsymbol"),
    recipientName: cell(raw, "recipientname"),
    paymentNote: cell(raw, "paymentnote"),
    bic: cell(raw, "bic"),
    format,
  };

  const result = schema.safeParse(row);
  if (!result.success) {
    errors.push(...result.error.issues.map((issue) => issue.message));
  }
  return {
    errors: [...new Set(errors)],
    rawAmount: [amountText, currencyText].filter(Boolean).join(" "),
    row,
    valid: errors.length === 0,
  };
}

/** `t` gives the messages of the `Validation` namespace, as for `schema`. */
export async function parseCsv(
  file: Blob,
  schema: z.ZodMiniType<PaymentFormData>,
  t: (key: string) => string
): Promise<ParsedRow[]> {
  const { default: Papa } = await import("papaparse");
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch (error) {
    throw readError(error);
  }

  const text = decodeText(bytes);
  const { data, errors, meta } = Papa.parse<RawRow>(text, {
    delimiter: detectDelimiter(text),
    header: true,
    // Excel leaves rows of bare delimiters under the table.
    skipEmptyLines: "greedy",
    transformHeader: normalizeHeader,
  });

  // An unclosed quote swallows the rows after it.
  const quoteError = errors.find((error) => error.type === "Quotes");
  if (quoteError) {
    throw readError(new Error(quoteError.message));
  }
  if (!data.length) {
    throw new CsvValidationError({ code: "empty" });
  }
  if (data.length > MAX_ROWS) {
    throw new CsvValidationError({
      code: "tooManyRows",
      params: { max: MAX_ROWS, count: data.length },
    });
  }

  const columns = meta.fields ?? [];
  const format = detectFormat(columns, data);
  return data.map((raw, index) =>
    parseRow(raw, columns, index + 1, format, schema, t)
  );
}
