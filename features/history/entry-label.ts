import type { PaymentRecord } from "@/features/payment/schema";

/**
 * A pinned entry's own name when it says more than the recipient. An
 * invoice's pin keeps the supplier's name, which every invoice shares.
 */
export function pinNote(entry: PaymentRecord): string | null {
  if (!entry.name || entry.invoice) {
    return null;
  }
  return entry.name === (entry.recipientName || entry.iban) ? null : entry.name;
}
