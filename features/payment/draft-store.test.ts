import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Draft } from "./draft";
import { EMPTY_PAYMENT, emptyDraft } from "./draft";
import type * as DraftStoreModule from "./draft-store";
import type { PaymentFormData } from "./schema";
import { getPaymentFingerprint, paymentStore } from "./store";

// The preference is written only when there is a window. Bun runs every test
// file on the same modules, so this one takes a copy of its own.
Object.assign(globalThis, {
  window: { localStorage: { getItem: () => null, setItem: () => undefined } },
});
const copy = "./draft-store?with-window";
const { draftStore, hydrateDraft } = (await import(
  copy
)) as typeof DraftStoreModule;

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";
const DE = "DE89370400440532013000";

const actions = () => draftStore.getState().actions;
const draft = () => draftStore.getState().draft;
const touched = () => Object.keys(draftStore.getState().touched).sort();
const preferences = () => {
  const { preferredCurrency, preferredFormat } = paymentStore.getState();
  return [preferredFormat, preferredCurrency];
};
const pristine = draftStore.getInitialState().draft;

function data(extra: Partial<PaymentFormData> = {}): PaymentFormData {
  return { ...EMPTY_PAYMENT, iban: SK, recipientName: "Ján Novák", ...extra };
}

beforeEach(() => {
  draftStore.setState({ draft: emptyDraft("bysquare", "EUR"), touched: {} });
  paymentStore.setState({
    history: [],
    preferredCurrency: "EUR",
    preferredFormat: "bysquare",
  });
});

describe("clear", () => {
  test("empties the form and keeps the format and currency", () => {
    actions().setFields(data({ amount: 5, currency: "CZK" }));
    const { id } = draft();
    actions().clear();
    expect(draft().data).toEqual({ ...EMPTY_PAYMENT, currency: "CZK" });
    expect(draft().id).not.toBe(id);
    expect(touched()).toEqual([]);
  });

  test("lets the next IBAN pick the format again", () => {
    actions().chooseFormat("epc");
    actions().clear();
    expect(draft().data.format).toBe("epc");
    expect(draft().formatChosen).toBeUndefined();
  });
});

describe("load", () => {
  test("starts an unlinked draft whose filled fields count as visited", () => {
    actions().setSaved(draft().id, "entry", "print");
    actions().load(data({ amount: 5 }));
    expect(draft().historyId).toBeUndefined();
    expect(draft().savedFingerprint).toBeUndefined();
    expect(draft().data).toEqual(data({ amount: 5 }));
    expect(touched()).toEqual([
      "amount",
      "currency",
      "format",
      "iban",
      "recipientName",
    ]);
  });

  test("a payment from history is already saved", () => {
    actions().load(data(), { fromHistory: true });
    expect(draft().savedFingerprint).toBe(getPaymentFingerprint(data()));
    expect(draft().historyId).toBeUndefined();
  });

  test("drops what belongs to a history entry", () => {
    const record = {
      ...data(),
      createdAt: "2026-12-01T10:00:00.000Z",
      id: "1",
      name: "Nájom",
    };
    actions().load(record);
    expect(draft().data).toEqual(data());
  });
});

describe("restore", () => {
  test("puts the draft back and marks its filled fields", () => {
    const before: Draft = { ...draft(), data: data({ amount: 3 }) };
    actions().clear();
    actions().restore(before);
    expect(draft()).toBe(before);
    expect(touched()).toContain("amount");
  });
});

describe("the history link", () => {
  test("setSaved ignores a draft that is no longer on screen", () => {
    const { id } = draft();
    actions().clear();
    actions().setSaved(id, "entry", "print");
    expect(draft().historyId).toBeUndefined();
    actions().setSaved(draft().id, "entry", "print");
    expect(draft()).toMatchObject({
      historyId: "entry",
      savedFingerprint: "print",
    });
  });

  test("forgetHistory lets go of its own entry only", () => {
    actions().load(data());
    actions().setSaved(draft().id, "mine", "print");
    const before = draft();
    actions().forgetHistory("other");
    expect(draft()).toBe(before);
    actions().forgetHistory("mine");
    expect(draft().historyId).toBeUndefined();
    expect(draft().savedFingerprint).toBe(getPaymentFingerprint(data()));
  });

  test("forgetHistory without an id lets go of any entry", () => {
    actions().setSaved(draft().id, "mine", "print");
    actions().forgetHistory();
    expect(draft().historyId).toBeUndefined();
  });
});

describe("the remembered format and currency", () => {
  test("a choice is remembered with the currency it forces", () => {
    actions().chooseFormat("spayd");
    expect(preferences()).toEqual(["spayd", "CZK"]);
    actions().setFormat("epc");
    expect(preferences()).toEqual(["epc", "EUR"]);
  });

  test("a format a link asked for is not", () => {
    actions().chooseFormat("spayd", false);
    actions().setFormat("epc", false);
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });

  test("a format picked by the IBAN, or of an opened payment, is not", () => {
    actions().setIban(CZ);
    expect(draft().data.format).toBe("spayd");
    actions().load(data({ format: "epc", iban: DE }));
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });

  test("a currency set in the form and a picked suggestion are", () => {
    actions().setField("currency", "CZK");
    expect(preferences()).toEqual(["bysquare", "CZK"]);
    actions().setFields({ currency: "EUR", format: "epc" });
    expect(preferences()).toEqual(["epc", "EUR"]);
  });

  test("an edit after a link's format does not remember that format", () => {
    actions().chooseFormat("epc", false);
    actions().setField("amount", 4);
    actions().setFields({ paymentNote: "Nájom" });
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });

  test("undoing a choice takes the preference back", () => {
    const before = draft();
    actions().chooseFormat("spayd");
    actions().restore(before);
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });

  test("an invoice's format is not remembered", () => {
    actions().restore({
      ...draft(),
      data: data({ format: "epc" }),
      mode: "invoice",
    });
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });
});

describe("hydrateDraft", () => {
  const stored: Draft = {
    data: data({ currency: "CZK", format: "spayd" }),
    id: "stored",
  };

  test("an untouched form takes the stored draft, which is no preference", () => {
    draftStore.setState({ draft: pristine, touched: {} });
    expect(hydrateDraft(stored)).toBe(false);
    expect(draft()).toBe(stored);
    expect(touched()).toContain("iban");
    expect(preferences()).toEqual(["bysquare", "EUR"]);
  });

  test("a payment typed before storage answered wins", () => {
    draftStore.setState({ draft: pristine, touched: {} });
    actions().setField("amount", 9);
    const typed = draft();
    expect(hydrateDraft(stored)).toBe(true);
    expect(draft()).toBe(typed);
  });

  test("empty storage leaves the form as it is", () => {
    draftStore.setState({ draft: pristine, touched: {} });
    expect(hydrateDraft(null)).toBe(false);
    expect(draft()).toBe(pristine);
  });
});
