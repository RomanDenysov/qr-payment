import type { QRBranding } from "@/features/payment/qr-generator";
import { generatePaymentQR } from "@/features/payment/qr-generator";
import type { Currency, PaymentFormData } from "@/features/payment/schema";
import type { CsvRow } from "./csv-parser";

export interface GeneratedQR {
  /** 0 when the QR carries no amount. */
  amount: number;
  currency: Currency;
  dataUrl: string;
  filename: string;
  iban: string;
  rowNumber: number;
}

export interface RowError {
  error: string;
  iban: string;
  rowNumber: number;
}

export interface GenerationProgress {
  current: number;
  total: number;
}

export interface BulkGenerationResult {
  errors: RowError[];
  results: GeneratedQR[];
}

const CHUNK_SIZE = 2;

function toPaymentData(row: CsvRow): PaymentFormData {
  return {
    format: row.format,
    currency: row.currency,
    iban: row.iban,
    amount: row.amount,
    variableSymbol: row.variableSymbol,
    specificSymbol: row.specificSymbol,
    constantSymbol: row.constantSymbol,
    recipientName: row.recipientName,
    paymentNote: row.paymentNote,
    bic: row.bic,
  };
}

function buildFilename(row: CsvRow): string {
  const ibanLast4 = row.iban.replace(/\s/gu, "").slice(-4);
  const amount = row.amount.toFixed(2).replace(".", "_");
  return `qr_${row.rowNumber}_${ibanLast4}_${amount}.png`;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function generateBulkQR(
  rows: CsvRow[],
  branding: QRBranding | undefined,
  onProgress?: (progress: GenerationProgress) => void
): Promise<BulkGenerationResult> {
  const results: GeneratedQR[] = [];
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);

    for (const row of chunk) {
      try {
        const data = toPaymentData(row);
        // biome-ignore lint/performance/noAwaitInLoops: one canvas render at a time keeps the tab responsive and the progress accurate
        const dataUrl = await generatePaymentQR(data, branding);

        results.push({
          rowNumber: row.rowNumber,
          iban: row.iban,
          amount: row.amount,
          currency: row.currency,
          dataUrl,
          filename: buildFilename(row),
        });
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "Neznáma chyba";
        console.error("[BulkGenerator] Row failed:", {
          row: row.rowNumber,
          iban: row.iban,
          error: errorMessage,
        });
        errors.push({
          rowNumber: row.rowNumber,
          iban: row.iban,
          error: errorMessage,
        });
      }

      onProgress?.({
        current: results.length + errors.length,
        total: rows.length,
      });
    }

    if (i + CHUNK_SIZE < rows.length) {
      await yieldToMain();
    }
  }

  return { results, errors };
}
