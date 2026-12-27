import type { Draft, DraftMode } from "@/features/payment/draft";
import { emptyDraft, toPaymentData } from "@/features/payment/draft";
import { draftStore, touchedFor } from "@/features/payment/draft-store";
import type { PaymentFormat } from "@/features/payment/format";
import type { RenderedQr } from "@/features/payment/qr-delivery";
import { recordDelivery } from "@/features/payment/qr-delivery";
import type {
  HistoryPayment,
  PaymentFormData,
  PaymentRecord,
} from "@/features/payment/schema";
import { getPaymentFingerprint, paymentStore } from "@/features/payment/store";
import {
  emptySupplier,
  formatForPayer,
  invoicePayment,
  newInvoice,
  suggestInvoiceNumber,
  todayIso,
} from "./invoice";
import { profileStore } from "./profile-store";
import type { Invoice, Supplier } from "./types";

/*
 * Everything that puts an invoice into the draft or changes it. The draft
 * store knows nothing about invoices beyond carrying one; each function here
 * sets the invoice and the payment that follows from it in one step.
 */

/** The supplier's own details from what the plain QR form holds: the account and name are theirs. */
function supplierFromPayment(data: PaymentFormData): Supplier {
  const country = data.iban.trim().toUpperCase().startsWith("CZ") ? "CZ" : "SK";
  return {
    ...emptySupplier(country),
    bic: data.bic ?? "",
    iban: data.iban,
    name: data.recipientName ?? "",
  };
}

function suggestedNumber(today: string): string {
  return suggestInvoiceNumber(
    paymentStore.getState().history,
    today,
    profileStore.getState().lastIssued
  );
}

function startInvoice(data: PaymentFormData): Invoice {
  const today = todayIso();
  return {
    ...newInvoice({
      lastNumber: undefined,
      supplier: profileStore.getState().supplier ?? supplierFromPayment(data),
      today,
    }),
    number: suggestedNumber(today),
  };
}

/**
 * The draft with this invoice: the payment follows it, in the format the
 * payer's bank reads unless the user picked one. EPC is euro only, so a
 * customer that brings EPC brings the euro with it.
 */
function withInvoice(draft: Draft, invoice: Invoice): Draft {
  const format = draft.formatChosen
    ? draft.data.format
    : formatForPayer(invoice);
  const next =
    format === "epc" && invoice.currency !== "EUR"
      ? { ...invoice, currency: "EUR" as const }
      : invoice;
  return {
    ...draft,
    data: invoicePayment(next, format),
    invoice: next,
    mode: "invoice",
  };
}

/** Plain QR or QR with an invoice. The first switch to an invoice starts one. */
export function setMode(mode: DraftMode): void {
  const { draft } = draftStore.getState();
  if ((draft.mode ?? "qr") === mode) {
    return;
  }
  // The entry the draft owns stays what it is: an invoice is not
  // rewritten into a plain payment, nor a payment into an invoice.
  const unlinked = { ...draft, historyId: undefined };
  if (mode === "qr") {
    draftStore.setState({
      draft: {
        ...unlinked,
        mode: "qr",
        // The invoice's payment is not saved again on its own until it changes.
        savedFingerprint: getPaymentFingerprint(draft.data),
      },
    });
    return;
  }
  draftStore.setState({
    draft: withInvoice(
      { ...unlinked, formatChosen: false, savedFingerprint: undefined },
      draft.invoice ?? startInvoice(draft.data)
    ),
  });
}

/** Changes the invoice; the payment (account, amount, VS) follows it. */
export function updateInvoice(change: (invoice: Invoice) => Invoice): void {
  const { draft } = draftStore.getState();
  if (draft.invoice) {
    draftStore.setState({ draft: withInvoice(draft, change(draft.invoice)) });
  }
}

/** The user picks the QR's format; it stops following the customer. The invoice keeps its currency; only EPC insists on the euro. */
export function chooseInvoiceFormat(format: PaymentFormat): void {
  const { draft } = draftStore.getState();
  if (draft.invoice) {
    draftStore.setState({
      draft: withInvoice(
        { ...draft, data: { ...draft.data, format }, formatChosen: true },
        draft.invoice
      ),
    });
  }
}

/** Empties the form for a new invoice: the next number, the same supplier. */
export function startNewInvoice(): void {
  const { data } = draftStore.getState().draft;
  const fresh = emptyDraft(data.format, data.currency ?? "EUR");
  draftStore.setState({
    draft: withInvoice(fresh, startInvoice(data)),
    touched: {},
  });
}

/** A new invoice like an issued one: same customer and items, the next number, today's date. */
export function copyInvoice(record: PaymentRecord): void {
  const { invoice } = record;
  if (!invoice) {
    return;
  }
  const today = todayIso();
  const fresh = emptyDraft(record.format, record.currency ?? "EUR");
  draftStore.setState({
    draft: withInvoice(fresh, {
      ...invoice,
      deliveryDate: "",
      issueDate: today,
      number: suggestedNumber(today),
      supplier: profileStore.getState().supplier ?? invoice.supplier,
      vsOverride: "",
    }),
    touched: {},
  });
}

/**
 * Opens a saved payment, in invoice mode when it is an invoice. The payment
 * is derived from the invoice again, so the two cannot disagree. History
 * keeps one entry per invoice number, so sending it again updates that entry
 * without the draft owning it.
 */
export function openFromHistory(entry: HistoryPayment): void {
  const { invoice } = entry;
  const payment = toPaymentData(entry);
  if (!invoice) {
    draftStore.getState().actions.load(payment, { fromHistory: true });
    return;
  }
  const data = invoicePayment(invoice, payment.format);
  draftStore.setState({
    draft: {
      data,
      formatChosen: data.format !== formatForPayer(invoice),
      id: crypto.randomUUID(),
      invoice,
      mode: "invoice",
    },
    touched: touchedFor(data),
  });
}

/** The invoice left the page as a PDF with this QR: its number is taken, and history keeps it as printed. */
export function issueInvoice(qr: RenderedQr, invoice: Invoice): void {
  profileStore.getState().actions.recordIssued({
    issueDate: invoice.issueDate,
    number: invoice.number.trim(),
  });
  recordDelivery("invoice", qr, invoice);
}

/*
 * The supplier typed into an invoice is the one the next invoice starts
 * with, and undoing that edit undoes it there too: undo puts the draft back
 * through the draft store, so this follows the draft and not `updateInvoice`.
 * Starting or opening an invoice is no edit of the supplier.
 */
draftStore.subscribe(({ draft }, { draft: previous }) => {
  const supplier = draft.invoice?.supplier;
  if (
    supplier &&
    previous.invoice &&
    draft.id === previous.id &&
    supplier !== previous.invoice.supplier
  ) {
    profileStore.getState().actions.setSupplier(supplier);
  }
});
