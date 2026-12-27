import { beforeEach, describe, expect, mock, test } from "bun:test";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { EMPTY_PAYMENT } from "@/features/payment/draft";
import { draftStore } from "@/features/payment/draft-store";
import type { RenderedQr } from "@/features/payment/qr-delivery";
import type { PaymentFormData, PaymentRecord } from "@/features/payment/schema";
import { paymentStore } from "@/features/payment/store";
import { profileStore } from "./profile-store";
import type { Invoice } from "./types";

// Analytics refuses to run outside a browser.
mock.module("@vercel/analytics", () => ({ track: () => undefined }));
const { recordDelivery, settleDraft } = await import(
  "@/features/payment/qr-delivery"
);
const {
  issueInvoice,
  openFromHistory,
  setMode,
  startNewInvoice,
  updateInvoice,
} = await import("./invoice-draft");

const IBAN = "SK3112000000198742637541";

function data(extra: Partial<PaymentFormData> = {}): PaymentFormData {
  return {
    ...EMPTY_PAYMENT,
    iban: IBAN,
    recipientName: "Ján Novák",
    ...extra,
  };
}

const save = (payment: PaymentFormData, ownedId?: string) =>
  paymentStore.getState().actions.saveToHistory(payment, ownedId);
const history = () => paymentStore.getState().history;

describe("invoices in history", () => {
  const actions = () => draftStore.getState().actions;
  const rendered = (): RenderedQr => {
    const { draft } = draftStore.getState();
    return {
      config: DEFAULT_CUSTOMIZER_CONFIG,
      dataUrl: "",
      draftId: draft.id,
      key: `${draft.id}|${JSON.stringify(draft.data)}`,
      payment: draft.data,
    };
  };
  const fillInvoice = (number: string) =>
    updateInvoice((invoice) => ({
      ...invoice,
      customer: { ...invoice.customer, city: "Trenčín", name: "Kaviareň" },
      issueDate: "2026-12-11",
      items: [{ ...invoice.items[0], description: "Web", unitPrice: 120 }],
      number,
      supplier: { ...invoice.supplier, iban: IBAN, name: "Webstudio" },
    }));

  beforeEach(() => {
    paymentStore.setState({ history: [] });
    profileStore.setState({ lastIssued: null });
    actions().load(data({ amount: 10 }));
    setMode("invoice");
  });
  const issue = () =>
    issueInvoice(rendered(), draftStore.getState().draft.invoice as Invoice);

  test("a half-typed invoice is not saved and takes no number", () => {
    fillInvoice("2026-0013");
    settleDraft(rendered());
    expect(history()).toEqual([]);
  });

  test("the PDF saves the invoice, and the next one continues its number", () => {
    fillInvoice("2026-0013");
    issue();
    expect(history()).toHaveLength(1);
    expect(history()[0]?.invoice?.number).toBe("2026-0013");
    expect(history()[0]?.amount).toBe(120);
    startNewInvoice();
    expect(draftStore.getState().draft.invoice?.number).toEndWith("-0014");
  });

  test("going back to a plain QR does not rewrite the invoice entry", () => {
    fillInvoice("2026-0013");
    issue();
    const [invoice] = history();
    setMode("qr");
    actions().setField("amount", 5);
    recordDelivery("download", rendered());
    expect(history()).toHaveLength(2);
    expect(history().find((p) => p.id === invoice?.id)).toBe(invoice);
    expect(history()[0]?.invoice).toBeUndefined();
  });

  test("invoices are kept when old payments are trimmed", () => {
    fillInvoice("2026-0013");
    issue();
    for (let index = 0; index < 60; index += 1) {
      save(data({ amount: index + 1 }));
    }
    expect(history().filter((p) => !p.invoice)).toHaveLength(50);
    expect(history().some((p) => p.invoice?.number === "2026-0013")).toBe(true);
  });

  test("an invoice entry is never rewritten by a plain payment or another number", () => {
    fillInvoice("2026-0013");
    issue();
    const [issued] = history();
    const owned = draftStore.getState().draft.historyId;
    // An undo back across the mode switch, or a plain save, with its link.
    save(data({ amount: 10 }), owned);
    // The same form with a new number and customer.
    fillInvoice("2026-0014");
    issue();
    expect(history().find((p) => p.id === issued?.id)).toBe(issued);
    expect(history().map((p) => p.invoice?.number)).toEqual([
      "2026-0014",
      undefined,
      "2026-0013",
    ]);
  });

  test("the QR alone does not save an invoice", () => {
    fillInvoice("2026-0013");
    recordDelivery("download", rendered());
    expect(history()).toHaveLength(1);
    expect(history()[0]?.invoice).toBeUndefined();
  });

  test("the suggested number skips numbers already issued", () => {
    fillInvoice("2026-0011");
    issue();
    startNewInvoice();
    fillInvoice("2026-0010");
    issue();
    startNewInvoice();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0012");
  });

  test("history keeps one entry per invoice number, however the draft got there", () => {
    fillInvoice("2026-0013");
    issue();
    const [issued] = history();
    // PDF, then the QR alone, then a fix and the PDF again.
    recordDelivery("download", rendered());
    updateInvoice((invoice) => ({
      ...invoice,
      items: [{ ...invoice.items[0], unitPrice: 130 }],
    }));
    issue();
    // Out to a plain QR and back.
    setMode("qr");
    setMode("invoice");
    fillInvoice("2026-0013");
    issue();
    const invoices = history().filter((p) => p.invoice);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]?.id).toBe(issued?.id);
    expect(invoices[0]?.amount).toBe(120);
  });

  test("an invoice opened from history and sent again stays one entry", () => {
    fillInvoice("2026-0013");
    issue();
    const [issued] = history();
    startNewInvoice();
    openFromHistory(issued as PaymentRecord);
    expect(draftStore.getState().draft.historyId).toBeUndefined();
    issue();
    expect(history().map((p) => p.id)).toEqual([issued?.id]);
  });

  test("sending an old invoice again does not pull the next number back into a gap", () => {
    for (const number of ["2026-0005", "2026-0006", "2026-0008", "2026-0009"]) {
      fillInvoice(number);
      issue();
      startNewInvoice();
    }
    const old = history().find((p) => p.invoice?.number === "2026-0005");
    openFromHistory(old as PaymentRecord);
    issue();
    startNewInvoice();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0010");
  });

  test("clearing history does not start the numbering over", () => {
    fillInvoice("2026-0013");
    issue();
    paymentStore.getState().actions.clearHistory();
    startNewInvoice();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0014");
  });
});
