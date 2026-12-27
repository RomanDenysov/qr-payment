import { describe, expect, test } from "bun:test";
import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { emptySupplier } from "@/features/invoice/invoice";
import { EMPTY_PAYMENT } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import { QrPlatbyDb } from "./db";
import type { DesignData } from "./design-storage";
import { saveDesigns } from "./design-storage";
import type { PaymentData } from "./payment-storage";
import { savePayments } from "./payment-storage";
import { designSlice, paymentSlice, profileSlice } from "./persistence";
import type { ProfileData } from "./profile-storage";
import { saveProfile } from "./profile-storage";
import type { SliceStorage } from "./slice-sync";
import { connectSlice } from "./slice-sync";

/** Opens the same database under two tabs' own connections. */
function twoTabs() {
  const name = `test-${crypto.randomUUID()}`;
  const open = () => new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
  return [open(), open()] as const;
}

/** Fake IndexedDB answers over a few timer ticks. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 30));

/** A store as the app's are: it holds the data and counts how often storage replaced it. */
async function connectStore<T extends object>(
  db: QrPlatbyDb,
  slice: SliceStorage<T, T>,
  empty: T,
  /** The data as the store keeps it, such as with its keys in another order. */
  hold: (data: T) => T = (data) => data
) {
  let held = empty;
  let replaced = 0;
  let save: (data: T) => void = () => undefined;
  let shown: () => void = () => undefined;
  await connectSlice(
    db,
    "payments",
    {
      hydrate: (loaded) => {
        held = loaded ? hold(loaded) : empty;
        return false;
      },
      replace: (loaded) => {
        held = loaded ? hold(loaded) : empty;
        replaced += 1;
      },
      snapshot: () => held,
      subscribe: (listener) => {
        save = listener;
      },
    },
    slice,
    {
      announce: () => undefined,
      onChange: (_label, reload) => {
        shown = reload;
      },
    }
  );
  return {
    change: async (next: T) => {
      held = next;
      save(next);
      await settled();
    },
    held: () => held,
    replaced: () => replaced,
    /** The user comes back to this tab. */
    show: async () => {
      shown();
      await settled();
    },
  };
}

function reversed<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).reverse()) as T;
}

function entry(id: string, extra: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    ...EMPTY_PAYMENT,
    createdAt: "2026-12-01T10:00:00.000Z",
    iban: "SK3112000000198742637541",
    id,
    ...extra,
  };
}

const NO_PAYMENTS: PaymentData = { clears: 0, history: [] };

describe("showing a tab again", () => {
  test("history that did not change is left alone", async () => {
    const [here, other] = twoTabs();
    await savePayments(other, { history: [entry("2"), entry("1")] });
    const tab = await connectStore(here, paymentSlice, NO_PAYMENTS, (data) => ({
      clears: 0,
      history: data.history.map(reversed),
    }));
    await tab.show();
    expect(tab.replaced()).toBe(0);
    // Also after a change made here, which storage reads back in its own shape.
    await tab.change({
      clears: 0,
      history: [
        entry("3", { name: undefined, qrDataUrl: "data:image/png;base64,AA" }),
        ...tab.held().history,
      ],
    });
    await tab.show();
    expect(tab.replaced()).toBe(0);
    expect(tab.held().history.map(({ id }) => id)).toEqual(["3", "2", "1"]);
  });

  test("an empty history stays the same empty history", async () => {
    const [here] = twoTabs();
    const tab = await connectStore(here, paymentSlice, NO_PAYMENTS);
    await tab.show();
    expect(tab.replaced()).toBe(0);
  });

  test("another tab's new entry, order and Clear history are taken over", async () => {
    const [here, other] = twoTabs();
    await savePayments(here, { history: [entry("1")] });
    const tab = await connectStore(here, paymentSlice, NO_PAYMENTS);
    await savePayments(other, { history: [entry("2")] });
    await tab.show();
    expect(tab.replaced()).toBe(1);
    expect(
      tab
        .held()
        .history.map(({ id }) => id)
        .sort()
    ).toEqual(["1", "2"]);
    await savePayments(other, { clears: 1, history: [] });
    await tab.show();
    expect(tab.replaced()).toBe(2);
    expect(tab.held().history).toEqual([]);
  });

  test("a save over another tab's change reads history again on its own", async () => {
    const [here, other] = twoTabs();
    await savePayments(here, { history: [entry("1")] });
    const tab = await connectStore(here, paymentSlice, NO_PAYMENTS);
    const theirs = await connectStore(other, paymentSlice, NO_PAYMENTS);
    await theirs.change({
      clears: 0,
      history: [entry("1", { name: "Nájom" })],
    });
    await tab.change({ clears: 0, history: [entry("2"), entry("1")] });
    expect(tab.replaced()).toBe(1);
    expect(tab.held().history.map(({ id, name }) => [id, name])).toEqual([
      ["2", undefined],
      ["1", "Nájom"],
    ]);
  });

  test("what could not be saved is saved again, not dropped", async () => {
    const [here, other] = twoTabs();
    let save: typeof paymentSlice.save = () =>
      Promise.reject(new DOMException("Full", "QuotaExceededError"));
    const tab = await connectStore(
      here,
      {
        ...paymentSlice,
        save: (db, data) => save(db, data),
      },
      NO_PAYMENTS
    );
    await tab.change({ clears: 0, history: [entry("invoice")] });
    await tab.show();
    expect(tab.held().history.map(({ id }) => id)).toEqual(["invoice"]);
    ({ save } = paymentSlice);
    await tab.show();
    expect(tab.replaced()).toBe(0);
    const stored = await paymentSlice.load(other);
    expect(stored?.history.map(({ id }) => id)).toEqual(["invoice"]);
  });

  test("a save undone at the very end is made again too", async () => {
    const [here, other] = twoTabs();
    const disk = new Set<string>();
    const save: typeof paymentSlice.save = async (db, data) => {
      const { transaction } = db;
      if (disk.has("full")) {
        // The disk is full when the transaction commits, after every write in it.
        db.transaction = ((...args: unknown[]) => {
          const body = args.pop() as () => Promise<unknown>;
          return Reflect.apply(transaction, db, [
            ...args,
            async () => {
              await body();
              throw new DOMException("Full", "QuotaExceededError");
            },
          ]);
        }) as typeof transaction;
      }
      try {
        return await paymentSlice.save(db, data);
      } finally {
        db.transaction = transaction;
      }
    };
    const tab = await connectStore(
      here,
      { ...paymentSlice, save },
      NO_PAYMENTS
    );
    const storedIds = async () =>
      (await paymentSlice.load(other))?.history.map(({ id }) => id) ?? [];

    await tab.change({ clears: 0, history: [entry("1")] });
    disk.add("full");
    await tab.change({ clears: 0, history: [entry("2"), entry("1")] });
    expect(await storedIds()).toEqual(["1"]);
    disk.clear();
    await tab.show();
    expect(await storedIds()).toEqual(["2", "1"]);

    // Clear history as well: no IBAN comes back.
    disk.add("full");
    await tab.change({ clears: 1, history: [] });
    disk.clear();
    await tab.show();
    expect(tab.held().history).toEqual([]);
    expect(await storedIds()).toEqual([]);
  });

  test("a retried save leaves the supplier another tab changed meanwhile", async () => {
    const [here, other] = twoTabs();
    const nobody: ProfileData = { lastIssued: null, supplier: null };
    const old = { ...emptySupplier("SK"), name: "Ján Novák" };
    await saveProfile(other, { lastIssued: null, supplier: old });
    const disk = new Set(["full"]);
    const tab = await connectStore(
      here,
      {
        ...profileSlice,
        save: (db, data) => {
          if (disk.has("full")) {
            throw new DOMException("Full", "QuotaExceededError");
          }
          return profileSlice.save(db, data);
        },
      },
      nobody
    );
    const lastIssued = { issueDate: "2026-12-27", number: "2026-0001" };
    await tab.change({ lastIssued, supplier: old });
    await saveProfile(other, {
      lastIssued: null,
      supplier: { ...old, name: "Eva Nováková" },
    });
    disk.clear();
    await tab.show();
    expect(tab.held().supplier?.name).toBe("Eva Nováková");
    expect(tab.held().lastIssued).toEqual(lastIssued);
  });

  test("designs and the supplier are compared whatever the order of their keys", async () => {
    const [here, other] = twoTabs();
    const designs: DesignData = {
      config: DEFAULT_CUSTOMIZER_CONFIG,
      templates: [{ config: DEFAULT_CUSTOMIZER_CONFIG, id: "t", name: "A" }],
    };
    await saveDesigns(other, designs);
    const design = await connectStore(here, designSlice, designs, (data) => ({
      ...data,
      config: reversed(data.config),
    }));
    await design.show();
    expect(design.replaced()).toBe(0);
    await saveDesigns(other, {
      ...designs,
      config: { ...designs.config, centerText: "ZAPLAŤ" },
    });
    await design.show();
    expect(design.replaced()).toBe(1);

    const nobody: ProfileData = { lastIssued: null, supplier: null };
    const unknown = await connectStore(here, profileSlice, nobody);
    await unknown.show();
    expect(unknown.replaced()).toBe(0);
    await saveProfile(other, {
      lastIssued: null,
      supplier: emptySupplier("SK"),
    });
    await unknown.show();
    expect(unknown.replaced()).toBe(1);
  });

  test("a browser without a saved design keeps the default one", async () => {
    const [here] = twoTabs();
    const tab = await connectStore(here, designSlice, {
      config: DEFAULT_CUSTOMIZER_CONFIG,
      templates: [],
    });
    await tab.show();
    expect(tab.replaced()).toBe(0);
  });
});
