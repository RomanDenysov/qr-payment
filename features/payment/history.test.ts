import { beforeEach, describe, expect, mock, test } from "bun:test";
import { EMPTY_PAYMENT, toPaymentData } from "./draft";
import { draftStore } from "./draft-store";
import type { RenderedQr } from "./qr-delivery";
import type { PaymentFormData, PaymentRecord } from "./schema";
import { paymentStore } from "./store";

// Analytics refuses to run outside a browser.
const tracked: string[] = [];
mock.module("@vercel/analytics", () => ({
  track: (name: string) => tracked.push(name),
}));
const { settleDraft } = await import("./qr-delivery");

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
    actions().load(toPaymentData(opened as PaymentRecord), {
      fromHistory: true,
    });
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
