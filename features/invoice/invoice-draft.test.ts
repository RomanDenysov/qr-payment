import { beforeEach, describe, expect, test } from "bun:test";
import { EMPTY_PAYMENT, emptyDraft } from "@/features/payment/draft";
import { draftStore } from "@/features/payment/draft-store";
import type { PaymentFormData, PaymentRecord } from "@/features/payment/schema";
import { getPaymentFingerprint, paymentStore } from "@/features/payment/store";
import { emptySupplier, invoicePayment, todayIso } from "./invoice";
import { profileStore } from "./profile-store";
import type { Invoice } from "./types";

const {
  chooseFormat: chooseInvoiceFormat,
  clear: startNewInvoice,
  copyInvoice,
  load: openInvoice,
  setMode,
  updateInvoice,
} = draftStore.getState().actions;

const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";

const actions = () => draftStore.getState().actions;
const draft = () => draftStore.getState().draft;
const invoice = () => draft().invoice as Invoice;
const supplier = () => profileStore.getState().supplier;

function data(extra: Partial<PaymentFormData> = {}): PaymentFormData {
  return { ...EMPTY_PAYMENT, iban: SK, recipientName: "Ján Novák", ...extra };
}

function fill(change: Partial<Invoice> = {}): void {
  updateInvoice((current) => ({
    ...current,
    customer: { ...current.customer, city: "040 01 Košice", name: "Kaviareň" },
    items: [
      {
        description: "Web",
        id: "item",
        quantity: 2,
        unit: "h",
        unitPrice: 60,
      },
    ],
    ...change,
  }));
}

/** The payment on screen is the one the invoice asks for. */
function expectDerived(): void {
  expect(draft().data).toEqual(invoicePayment(invoice(), draft().data.format));
}

function issued(extra: Partial<Invoice> = {}): PaymentRecord {
  fill({ issueDate: "2026-12-11", number: "2026-0013", ...extra });
  return {
    ...draft().data,
    createdAt: "2026-12-11T10:00:00.000Z",
    id: "entry",
    invoice: invoice(),
  };
}

beforeEach(() => {
  paymentStore.setState({
    history: [],
    preferredCurrency: "EUR",
    preferredFormat: "bysquare",
  });
  profileStore.setState({ lastIssued: null, supplier: null });
  draftStore.setState({ draft: emptyDraft("bysquare", "EUR"), touched: {} });
});

describe("setMode", () => {
  test("the first switch starts an invoice from the payment's account", () => {
    actions().load(data({ iban: CZ }));
    setMode("invoice");
    expect(draft().mode).toBe("invoice");
    expect(invoice().supplier).toMatchObject({
      country: "CZ",
      iban: CZ,
      name: "Ján Novák",
    });
    expect(invoice().issueDate).toBe(todayIso());
    expect(draft().data.format).toBe("spayd");
    expectDerived();
    // Only what the user types into the invoice goes to the profile.
    expect(supplier()).toBeNull();
  });

  test("the remembered supplier comes before the payment's account", () => {
    const mine = { ...emptySupplier("SK"), iban: SK, name: "Webstudio" };
    profileStore.setState({ supplier: mine });
    actions().load(data({ iban: CZ }));
    setMode("invoice");
    expect(invoice().supplier).toBe(mine);
  });

  test("either way lets go of the history entry, and the invoice stays", () => {
    actions().load(data());
    actions().setSaved(draft().id, "entry", "print");
    const { id } = draft();
    setMode("invoice");
    expect(draft().historyId).toBeUndefined();
    expect(draft().savedFingerprint).toBeUndefined();
    fill();
    const kept = invoice();
    actions().setSaved(id, "entry", "print");
    setMode("qr");
    expect(draft().id).toBe(id);
    expect(draft().historyId).toBeUndefined();
    // The invoice's payment is not saved on its own until it changes.
    expect(draft().savedFingerprint).toBe(getPaymentFingerprint(draft().data));
    expect(draft().data.amount).toBe(120);
    actions().setField("amount", 1);
    setMode("invoice");
    expect(invoice()).toBe(kept);
    expect(draft().data.amount).toBe(120);
  });

  test("the mode already on changes nothing", () => {
    const before = draft();
    setMode("qr");
    expect(draft()).toBe(before);
    setMode("invoice");
    const started = draft();
    setMode("invoice");
    expect(draft()).toBe(started);
  });

  test("a format picked for the QR does not bind the invoice", () => {
    actions().load(data());
    actions().chooseFormat("epc");
    setMode("invoice");
    expect(draft().formatChosen).toBe(false);
    expect(draft().data.format).toBe("bysquare");
  });
});

describe("updateInvoice", () => {
  beforeEach(() => {
    actions().load(data());
    setMode("invoice");
  });

  test("the payment follows every change", () => {
    fill({ number: "2026-0042" });
    expect(draft().data).toMatchObject({
      amount: 120,
      paymentNote: "Faktúra 2026-0042",
      variableSymbol: "20260042",
    });
    expectDerived();
  });

  test("the format follows the customer, and EPC brings the euro", () => {
    fill({ currency: "CZK" });
    const abroad = (country: string) =>
      updateInvoice((current) => ({
        ...current,
        customer: { ...current.customer, country },
      }));
    abroad("CZ");
    expect(draft().data).toMatchObject({ currency: "CZK", format: "spayd" });
    abroad("DE");
    expect(draft().data).toMatchObject({ currency: "EUR", format: "epc" });
    expect(invoice().currency).toBe("EUR");
    expectDerived();
  });

  test("a picked format stays when the customer changes", () => {
    fill();
    chooseInvoiceFormat("epc");
    expect(draft().formatChosen).toBe(true);
    updateInvoice((current) => ({
      ...current,
      customer: { ...current.customer, country: "CZ" },
    }));
    expect(draft().data.format).toBe("epc");
    expectDerived();
  });

  test("the supplier typed here is remembered, also when it is undone", () => {
    const before = draft();
    const named = (name: string) =>
      updateInvoice((current) => ({
        ...current,
        supplier: { ...current.supplier, name },
      }));
    named("Webstudio");
    expect(supplier()).toBe(invoice().supplier);
    actions().restore(before);
    expect(supplier()).toBe(before.invoice?.supplier as never);
    expect(supplier()?.name).toBe("Ján Novák");
  });

  test("other changes leave the remembered supplier alone", () => {
    fill();
    expect(supplier()).toBeNull();
  });

  test("a draft without an invoice stays as it is", () => {
    actions().load(data());
    const before = draft();
    updateInvoice((current) => ({ ...current, number: "1" }));
    expect(draft()).toBe(before);
  });
});

describe("invoices from history", () => {
  beforeEach(() => {
    actions().load(data());
    setMode("invoice");
  });

  test("opening one derives its payment again and owns no entry", () => {
    const record = issued();
    openInvoice({ ...record, amount: 999 });
    expect(invoice()).toBe(record.invoice as Invoice);
    expect(draft().data.amount).toBe(120);
    expect(draft().mode).toBe("invoice");
    expect(draft().formatChosen).toBe(false);
    expect(draft().historyId).toBeUndefined();
    expect(draftStore.getState().touched.iban).toBe(true);
    openInvoice({ ...record, format: "epc" });
    expect(draft().formatChosen).toBe(true);
    expect(draft().data.format).toBe("epc");
  });

  test("opening one with another supplier does not change the profile", () => {
    const record = issued();
    const mine = { ...emptySupplier("SK"), name: "Webstudio" };
    profileStore.setState({ supplier: mine });
    openInvoice(record);
    expect(supplier()).toBe(mine);
  });

  test("a copy takes the next number, today and the supplier of today", () => {
    const record = issued({
      deliveryDate: "2026-12-10",
      vsOverride: "77",
    });
    const mine = { ...emptySupplier("SK"), iban: SK, name: "Webstudio" };
    paymentStore.setState({ history: [record] });
    profileStore.setState({ supplier: mine });
    const { id } = draft();
    copyInvoice(record);
    expect(invoice()).toMatchObject({
      customer: record.invoice?.customer,
      deliveryDate: "",
      issueDate: todayIso(),
      items: record.invoice?.items,
      supplier: mine,
      vsOverride: "",
    });
    expect(invoice().number).toEndWith("-0014");
    expect(draft().id).not.toBe(id);
    expect(draftStore.getState().touched).toEqual({});
    expectDerived();
  });

  test("a plain payment has no invoice to copy", () => {
    const before = draft();
    copyInvoice({ ...data(), createdAt: "", id: "1" });
    expect(draft()).toBe(before);
  });

  test("a new invoice is empty, with the next number and the same supplier", () => {
    const record = issued();
    paymentStore.setState({ history: [record] });
    startNewInvoice();
    expect(draft().mode).toBe("invoice");
    expect(invoice().number).toEndWith("-0014");
    expect(invoice().customer.name).toBe("");
    expect(invoice().supplier).toMatchObject({ iban: SK, name: "Ján Novák" });
    expect(draftStore.getState().touched).toEqual({});
    expectDerived();
  });
});
