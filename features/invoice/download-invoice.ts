import { renderPrintQr } from "@/features/customizer/export-vector";
import type { CustomizerConfig } from "@/features/customizer/types";
import type { PaymentFormData } from "@/features/payment/schema";
import type { InvoiceDocument } from "./invoice-document";
import { invoiceDocument } from "./invoice-document";
import { buildInvoicePdf } from "./invoice-pdf";
import type { Invoice } from "./types";

/** The printed QR is 38 mm wide: 600 px is about 400 dpi. */
const PRINT_QR_PX = 600;

/**
 * Builds the invoice PDF with its payment QR in the given design and saves
 * it. Used by the generator and by history; a re-download prints the same
 * invoice and payment, with the QR in the design picked now.
 */
export async function downloadInvoicePdf(
  invoice: Invoice,
  payment: PaymentFormData,
  config: CustomizerConfig
): Promise<InvoiceDocument> {
  const doc = invoiceDocument(invoice, payment.format);
  const qr = await renderPrintQr(payment, config, PRINT_QR_PX);
  const blob = await buildInvoicePdf(doc, qr);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = doc.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Safari starts the download after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return doc;
}
