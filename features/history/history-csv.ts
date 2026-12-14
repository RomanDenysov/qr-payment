import type { PaymentRecord } from "@/features/payment/schema";

/** The saved payments as CSV, with the column names of the bulk CSV import. */
export async function toHistoryCsv(entries: PaymentRecord[]): Promise<string> {
  const Papa = await import("papaparse");
  return Papa.unparse(
    entries.map((entry) => ({
      createdAt: entry.createdAt,
      format: entry.format ?? "bysquare",
      recipientName: entry.recipientName ?? "",
      iban: entry.iban,
      amount: entry.amount ?? "",
      currency: entry.currency ?? "EUR",
      variableSymbol: entry.variableSymbol ?? "",
      specificSymbol: entry.specificSymbol ?? "",
      constantSymbol: entry.constantSymbol ?? "",
      paymentNote: entry.paymentNote ?? "",
    }))
  );
}
