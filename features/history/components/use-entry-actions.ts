"use client";

import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useCustomizerConfig } from "@/features/customizer/store";
import { invoicePayment } from "@/features/invoice/invoice";
import { copyInvoice, openFromHistory } from "@/features/invoice/invoice-draft";
import { toPaymentData } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import { usePaymentActions } from "@/features/payment/store";
import { useRouter } from "@/i18n/navigation";
import { printable } from "../history-list";

/** What a row's buttons do with its entry: open, copy, print again, pin. */
export function useEntryActions() {
  const t = useTranslations("History.page");
  const { nameEntry, unnameEntry } = usePaymentActions();
  const customizer = useCustomizerConfig();
  const router = useRouter();

  const openEntry = (entry: PaymentRecord) => {
    openFromHistory(entry);
    track("history_item_selected", { source: "page" });
    router.push("/");
  };

  const copyEntry = (entry: PaymentRecord) => {
    copyInvoice(entry);
    track("invoice_started", { source: "copy" });
    router.push("/");
  };

  const downloadPdf = async (entry: PaymentRecord) => {
    if (!(entry.invoice && printable(entry.invoice))) {
      return;
    }
    try {
      // Derived again from the invoice, so the QR always pays what it prints.
      const payment = invoicePayment(
        entry.invoice,
        toPaymentData(entry).format
      );
      // The PDF builder and the QR encoders load on the first re-download only.
      const { downloadInvoicePdf } = await import(
        "@/features/invoice/download-invoice"
      );
      const doc = await downloadInvoicePdf(entry.invoice, payment, customizer);
      track("invoice_pdf_downloaded", {
        bilingual: entry.invoice.bilingual,
        customer: entry.invoice.customer.kind,
        format: payment.format,
        items: entry.invoice.items.length,
        language: doc.language,
        source: "history",
      });
    } catch (error) {
      console.error("[HistoryTable] Failed to build the invoice PDF:", error);
      toast.error(t("pdfFailed"));
    }
  };

  const togglePin = (entry: PaymentRecord) => {
    if (entry.name) {
      unnameEntry(entry.id);
      track("history_entry_unpinned");
    } else {
      nameEntry(entry.id, entry.recipientName || entry.iban);
      track("history_entry_pinned");
    }
  };

  return { copyEntry, downloadPdf, openEntry, togglePin };
}
