import type { PaymentRecord } from "@/features/payment/schema";

/**
 * The saved payments as CSV for a spreadsheet. Cells that start like a
 * formula (=, +, -, @) get a leading quote, also a note such as "-10 %":
 * a recipient name or note can come from a scanned QR code.
 */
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
      invoiceNumber: entry.invoice?.number ?? "",
      customer: entry.invoice?.customer.name ?? "",
    })),
    { escapeFormulae: true }
  );
}
