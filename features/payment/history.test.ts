import { beforeEach, describe, expect, test } from "bun:test";
import { EMPTY_PAYMENT } from "./draft";
import type { PaymentFormData } from "./schema";
import { paymentStore } from "./store";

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
