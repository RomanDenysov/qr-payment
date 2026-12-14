import { beforeEach, describe, expect, mock, test } from "bun:test";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { profileStore } from "@/features/invoice/profile-store";
import { EMPTY_PAYMENT } from "./draft";
import { draftStore } from "./draft-store";
import type { RenderedQr } from "./qr-delivery";
import type { PaymentFormData, PaymentRecord } from "./schema";
import { paymentStore } from "./store";

// Analytics refuses to run outside a browser.
const tracked: string[] = [];
mock.module("@vercel/analytics", () => ({
  track: (name: string) => tracked.push(name),
}));
const { recordDelivery, settleDraft } = await import("./qr-delivery");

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

describe("saveToHistory", () => {
  beforeEach(() => {
    paymentStore.setState({ history: [] });
  });

  test("a draft keeps updating the entry it created", () => {
    const id = save(data({ amount: 1 }));
    expect(id).toBeString();
    expect(save(data({ amount: 15 }), id)).toBe(id);
    expect(history().map((p) => p.id)).toEqual([id as string]);
    expect(history()[0]?.amount).toBe(15);
  });

  test("a named entry is never rewritten by the draft that made it", () => {
    const id = save(data({ amount: 1 })) as string;
    paymentStore.getState().actions.nameEntry(id, "Nájom");
    const next = save(data({ amount: 2 }), id);
    expect(next).not.toBe(id);
    expect(history().map((p) => [p.amount, p.name])).toEqual([
      [2, undefined],
      [1, "Nájom"],
    ]);
  });

  test("a payment equal to another entry moves that entry up instead of copying it", () => {
    const rent = save(data({ amount: 500 })) as string;
    save(data({ amount: 20, iban: "CZ6508000000192000145399" }));
    const step = save(data({ amount: 50 }));
    // Typing on reaches the rent payment: the in-between entry goes.
    expect(save(data({ amount: 500 }), step)).toBeUndefined();
    expect(history().map((p) => p.id)).toEqual([rent, expect.any(String)]);
    expect(history()).toHaveLength(2);
  });

  test("editing a payment picked from history adds a new entry", () => {
    const rent = save(data({ amount: 500 })) as string;
    // Loaded from history: no owned entry. Unchanged, it only moves up.
    expect(save(data({ amount: 500 }))).toBeUndefined();
    const edited = save(data({ amount: 450 }));
    expect(edited).not.toBe(rent);
    expect(history().map((p) => p.amount)).toEqual([450, 500]);
  });
});

describe("the draft's automatic save", () => {
  const actions = () => draftStore.getState().actions;
  const settle = () => {
    const { draft } = draftStore.getState();
    const qr: RenderedQr = {
      config: {} as RenderedQr["config"],
      dataUrl: "",
      draftId: draft.id,
      key: draft.id,
      payment: draft.data,
    };
    settleDraft(qr);
  };

  beforeEach(() => {
    paymentStore.setState({ history: [] });
    actions().load(data({ amount: 10 }));
  });

  test("a reload of the same draft does not move its entry up", () => {
    settle();
    const [entry] = history();
    save(data({ amount: 99, iban: "CZ6508000000192000145399" }));
    // The draft comes back from IndexedDB and settles again, unchanged.
    settle();
    expect(history()[1]).toBe(entry);
  });

  test("a payment removed from history does not come back until it changes", () => {
    settle();
    const id = draftStore.getState().draft.historyId as string;
    paymentStore.getState().actions.removeFromStorage(id);
    actions().forgetHistory(id);
    settle();
    expect(history()).toEqual([]);
    actions().setField("amount", 11);
    settle();
    expect(history().map((p) => p.amount)).toEqual([11]);
  });

  test("a payment opened from history stays in its place", () => {
    settle();
    const [opened] = history();
    save(data({ amount: 99, iban: "CZ6508000000192000145399" }));
    actions().load(opened as PaymentRecord, { fromHistory: true });
    settle();
    expect(history()[1]).toBe(opened);
  });

  test("qr_valid counts a draft once, even after history was cleared before it", () => {
    tracked.length = 0;
    actions().clear();
    actions().forgetHistory();
    actions().setFields(data({ amount: 3 }));
    settle();
    settle();
    expect(tracked.filter((name) => name === "qr_valid")).toHaveLength(1);
  });

  test("clearing history keeps the payment on screen out of it", () => {
    settle();
    paymentStore.getState().actions.clearHistory();
    actions().forgetHistory();
    settle();
    expect(history()).toEqual([]);
    expect(draftStore.getState().draft.data.amount).toBe(10);
  });
});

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
    actions().updateInvoice((invoice) => ({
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
    actions().setMode("invoice");
  });
  const issue = () =>
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);

  test("a half-typed invoice is not saved and takes no number", () => {
    fillInvoice("2026-0013");
    settleDraft(rendered());
    expect(history()).toEqual([]);
  });

  test("the PDF saves the invoice, and the next one continues its number", () => {
    fillInvoice("2026-0013");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    expect(history()).toHaveLength(1);
    expect(history()[0]?.invoice?.number).toBe("2026-0013");
    expect(history()[0]?.amount).toBe(120);
    actions().clear();
    expect(draftStore.getState().draft.invoice?.number).toEndWith("-0014");
  });

  test("going back to a plain QR does not rewrite the invoice entry", () => {
    fillInvoice("2026-0013");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    const [invoice] = history();
    actions().setMode("qr");
    actions().setField("amount", 5);
    recordDelivery("download", rendered());
    expect(history()).toHaveLength(2);
    expect(history().find((p) => p.id === invoice?.id)).toBe(invoice);
    expect(history()[0]?.invoice).toBeUndefined();
  });

  test("invoices are kept when old payments are trimmed", () => {
    fillInvoice("2026-0013");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    for (let index = 0; index < 60; index += 1) {
      save(data({ amount: index + 1 }));
    }
    expect(history().filter((p) => !p.invoice)).toHaveLength(50);
    expect(history().some((p) => p.invoice?.number === "2026-0013")).toBe(true);
  });

  test("an invoice entry is never rewritten by a plain payment or another number", () => {
    fillInvoice("2026-0013");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    const [issued] = history();
    const owned = draftStore.getState().draft.historyId;
    // An undo back across the mode switch, or a plain save, with its link.
    save(data({ amount: 10 }), owned);
    // The same form with a new number and customer.
    fillInvoice("2026-0014");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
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
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    actions().clear();
    fillInvoice("2026-0010");
    recordDelivery("invoice", rendered(), draftStore.getState().draft.invoice);
    actions().clear();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0012");
  });

  test("history keeps one entry per invoice number, however the draft got there", () => {
    fillInvoice("2026-0013");
    issue();
    const [issued] = history();
    // PDF, then the QR alone, then a fix and the PDF again.
    recordDelivery("download", rendered());
    actions().updateInvoice((invoice) => ({
      ...invoice,
      items: [{ ...invoice.items[0], unitPrice: 130 }],
    }));
    issue();
    // Out to a plain QR and back.
    actions().setMode("qr");
    actions().setMode("invoice");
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
    actions().clear();
    actions().load(issued as PaymentRecord, { fromHistory: true });
    expect(draftStore.getState().draft.historyId).toBeUndefined();
    issue();
    expect(history().map((p) => p.id)).toEqual([issued?.id]);
  });

  test("sending an old invoice again does not pull the next number back into a gap", () => {
    for (const number of ["2026-0005", "2026-0006", "2026-0008", "2026-0009"]) {
      fillInvoice(number);
      issue();
      actions().clear();
    }
    const old = history().find((p) => p.invoice?.number === "2026-0005");
    actions().load(old as PaymentRecord, { fromHistory: true });
    issue();
    actions().clear();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0010");
  });

  test("clearing history does not start the numbering over", () => {
    fillInvoice("2026-0013");
    issue();
    paymentStore.getState().actions.clearHistory();
    actions().clear();
    expect(draftStore.getState().draft.invoice?.number).toBe("2026-0014");
  });
});
