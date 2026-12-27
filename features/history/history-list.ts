import { invoiceProblems, vatBlock } from "@/features/invoice/invoice";
import type { Invoice } from "@/features/invoice/types";
import type { PaymentFormat } from "@/features/payment/format";
import type { PaymentRecord } from "@/features/payment/schema";

export type FormatFilter = PaymentFormat | "all";
export type KindFilter = "all" | "qr" | "invoice";

export interface HistoryFilter {
  format: FormatFilter;
  kind: KindFilter;
  query: string;
}

/** What the generator itself would print: nothing missing and no VAT payer. */
export function printable(invoice: Invoice): boolean {
  return !vatBlock(invoice) && invoiceProblems(invoice).length === 0;
}

/** Pinned entries first, then the newest. */
export function ordered(history: PaymentRecord[]): PaymentRecord[] {
  return [...history].sort((a, b) => {
    if (Boolean(a.name) !== Boolean(b.name)) {
      return a.name ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function matches(entry: PaymentRecord, query: string): boolean {
  if (!query) {
    return true;
  }
  const needle = query.toLowerCase().replace(/\s+/gu, "");
  return [
    entry.recipientName,
    entry.name,
    entry.iban,
    entry.variableSymbol,
    entry.paymentNote,
    entry.invoice?.number,
    entry.invoice?.customer.name,
  ].some((value) => value?.toLowerCase().replace(/\s+/gu, "").includes(needle));
}

/** The entries the table shows, in its order. */
export function filterHistory(
  history: PaymentRecord[],
  { format, kind, query }: HistoryFilter
): PaymentRecord[] {
  return ordered(history).filter(
    (entry) =>
      (format === "all" || (entry.format ?? "bysquare") === format) &&
      (kind === "all" || (kind === "invoice") === Boolean(entry.invoice)) &&
      matches(entry, query.trim())
  );
}

/** The selection with one entry ticked or unticked. */
export function withSelected(
  selected: ReadonlySet<string>,
  id: string,
  on: boolean
): Set<string> {
  const next = new Set(selected);
  if (on) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return next;
}
