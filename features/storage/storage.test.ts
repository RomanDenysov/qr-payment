import { describe, expect, test } from "bun:test";
import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { emptySupplier, newInvoice } from "@/features/invoice/invoice";
import { toPaymentData } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import { hydratePayments, paymentStore } from "@/features/payment/store";
import { QrPlatbyDb } from "./db";
import { adoptDesigns, loadDesigns, saveDesigns } from "./design-storage";
import { loadDraft, saveDraft } from "./draft-storage";
import { importFromLocalStorage } from "./import-local-storage";
import { adoptPayments, loadPayments, savePayments } from "./payment-storage";
import { loadProfile, saveProfile } from "./profile-storage";
import { createWriter } from "./slice-sync";

const LOGO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const SVG_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';

function freshDb() {
  return new QrPlatbyDb(`test-${crypto.randomUUID()}`, {
    IDBKeyRange,
    indexedDB,
  });
}

function localStorageOf(entries: Record<string, unknown>) {
  const raw = new Map(
    Object.entries(entries).map(([key, value]) => [
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    ])
  );
  return {
    getItem: (key: string) => raw.get(key) ?? null,
    raw,
    removeItem: (key: string) => {
      raw.delete(key);
    },
    setItem: (key: string, value: string) => {
      raw.set(key, value);
    },
  };
}

function payment(
  id: string,
  extra: Partial<PaymentRecord> = {}
): PaymentRecord {
  return {
    amount: 10,
    createdAt: "2026-12-01T10:00:00.000Z",
    currency: "EUR",
    format: "bysquare",
    iban: `SK31120000001987426375${id.padStart(2, "0")}`,
    id,
    qrDataUrl: "data:image/png;base64,AAAA",
    ...extra,
  } as PaymentRecord;
}

describe("importFromLocalStorage", () => {
  test("moves history, the payment on screen and designs, without images", async () => {
    const db = freshDb();
    const history = [payment("2", { name: "Nájom" }), payment("1")];
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrCustomizer.v1": {
          state: {
            config: { ...DEFAULT_CUSTOMIZER_CONFIG, logo: LOGO },
            templates: [
              {
                config: { ...DEFAULT_CUSTOMIZER_CONFIG, logo: LOGO },
                id: "t1",
                name: "A",
              },
              {
                config: { ...DEFAULT_CUSTOMIZER_CONFIG, logo: SVG_LOGO },
                id: "t2",
                name: "B",
              },
            ],
          },
          version: 0,
        },
        "qrPayments.v1": {
          state: { current: history[0], history, preferredFormat: "spayd" },
          version: 0,
        },
      })
    );

    const payments = await loadPayments(db);
    expect(payments?.history.map((p) => p.id)).toEqual(["2", "1"]);
    expect(payments?.history[0]?.name).toBe("Nájom");
    expect(payments?.history.some((p) => "qrDataUrl" in p)).toBe(false);

    // The payment on screen becomes the draft, not linked to its history
    // entry, so editing it later leaves "Nájom" as it was.
    const draft = await loadDraft(db);
    expect(draft?.data.iban).toBe(history[0]?.iban);
    expect(draft?.data).not.toHaveProperty("qrDataUrl");
    expect(draft?.data).not.toHaveProperty("name");
    expect(draft?.historyId).toBeUndefined();

    const designs = await loadDesigns(db);
    expect(designs?.config.logo).toBe(LOGO);
    expect(
      designs?.templates.map((t) => [t.id, t.name, t.config.logo])
    ).toEqual([
      ["t1", "A", LOGO],
      ["t2", "B", SVG_LOGO],
    ]);
    // The current design and t1 share one stored logo.
    expect(await db.assets.count()).toBe(2);
  });

  test("runs once, so later localStorage writes by an old tab are not re-imported", async () => {
    const db = freshDb();
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrPayments.v1": { state: { history: [payment("1")] } },
      })
    );
    // As at every start: the store takes what the import wrote.
    adoptPayments(db, await loadPayments(db));
    await savePayments(db, { history: [] });
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrPayments.v1": { state: { history: [payment("1"), payment("2")] } },
      })
    );
    expect(await loadPayments(db)).toBeNull();
  });

  test("converts the studio and branding stores that predate qrCustomizer.v1", async () => {
    const db = freshDb();
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrBranding.v1": {
          state: {
            templates: [
              {
                config: { fgColor: "#112233", logo: LOGO },
                id: "b1",
                name: "Old",
              },
            ],
          },
        },
        "qrStudio.v1": {
          state: { config: { ...DEFAULT_CUSTOMIZER_CONFIG, centerText: "Hi" } },
        },
      })
    );
    const designs = await loadDesigns(db);
    expect(designs?.config.centerText).toBe("Hi");
    expect(designs?.templates[0]?.config.fgFill).toEqual({
      color: "#112233",
      kind: "solid",
    });
    expect(designs?.templates[0]?.config.logo).toBe(LOGO);
  });

  test("leaves no payment data in localStorage, only the format and currency", async () => {
    const db = freshDb();
    const storage = localStorageOf({
      "qrPayments.v1": {
        state: {
          current: payment("1"),
          history: [payment("1")],
          preferredCurrency: "CZK",
          preferredFormat: "spayd",
        },
        version: 0,
      },
    });
    await importFromLocalStorage(db, storage);
    expect(JSON.parse(storage.raw.get("qrPayments.v1") ?? "")).toEqual({
      state: { preferredCurrency: "CZK", preferredFormat: "spayd" },
      version: 0,
    });
    // A tab still on the old release writes history back: the next start removes it again.
    storage.setItem(
      "qrPayments.v1",
      JSON.stringify({ state: { history: [payment("2")] }, version: 0 })
    );
    await importFromLocalStorage(db, storage);
    expect(storage.raw.get("qrPayments.v1")).not.toContain("SK31");
    expect((await loadPayments(db))?.history.map((p) => p.id)).toEqual(["1"]);
  });

  test("an unreadable qrCustomizer.v1 does not bring back the older studio design", async () => {
    const db = freshDb();
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrCustomizer.v1": "{broken",
        "qrStudio.v1": {
          state: {
            config: { ...DEFAULT_CUSTOMIZER_CONFIG, centerText: "Old" },
          },
        },
      })
    );
    expect(await loadDesigns(db)).toBeNull();
  });

  test("skips unreadable entries instead of failing", async () => {
    const db = freshDb();
    await importFromLocalStorage(
      db,
      localStorageOf({
        "qrCustomizer.v1": "{not json",
        "qrPayments.v1": {
          state: { history: [{ broken: true }, payment("1")] },
        },
      })
    );
    expect((await loadPayments(db))?.history.map((p) => p.id)).toEqual(["1"]);
    expect(await loadDesigns(db)).toBeNull();
  });
});

describe("saving", () => {
  test("drops logos no design uses any more", async () => {
    const db = freshDb();
    const config = { ...DEFAULT_CUSTOMIZER_CONFIG, logo: LOGO };
    await saveDesigns(db, {
      config,
      templates: [
        { config: { ...config, logo: SVG_LOGO }, id: "t", name: "T" },
      ],
    });
    expect(await db.assets.count()).toBe(2);
    await saveDesigns(db, { config, templates: [] });
    expect(await db.assets.count()).toBe(1);
  });

  test("the writer saves one value at a time and skips to the newest", async () => {
    const saved: number[] = [];
    let release: () => void = () => undefined;
    const write = createWriter("test", async (value: number) => {
      saved.push(value);
      if (value === 1) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    });
    write(1);
    write(2);
    write(3);
    expect(saved).toEqual([1]);
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saved).toEqual([1, 3]);
  });
});

describe("hydratePayments", () => {
  test("keeps what was saved before IndexedDB answered on top", () => {
    paymentStore.setState({ history: [payment("1")] });
    const dirty = hydratePayments({ history: [payment("1"), payment("5")] });
    expect(dirty).toBe(true);
    expect(paymentStore.getState().history.map((p) => p.id)).toEqual([
      "1",
      "5",
    ]);
  });

  test("an untouched store takes storage as it is and needs no save", () => {
    paymentStore.setState({ history: [] });
    expect(hydratePayments({ history: [payment("5")] })).toBe(false);
    expect(paymentStore.getState().history.map((p) => p.id)).toEqual(["5"]);
    paymentStore.setState({ history: [] });
    expect(hydratePayments(null)).toBe(false);
  });
});

describe("draft storage", () => {
  test("round-trips the draft with its history link", async () => {
    const db = freshDb();
    const data = toPaymentData(payment("3"));
    const draft = { data, historyId: "h1", id: "d1", savedFingerprint: "f1" };
    await saveDraft(db, draft);
    expect(await loadDraft(db)).toEqual(draft);
  });

  test("reads a row from before the draft store as an unlinked draft", async () => {
    const db = freshDb();
    const { qrDataUrl: _qr, ...record } = payment("3", { name: "Nájom" });
    await db.drafts.put({ id: "current", payment: record });
    const draft = await loadDraft(db);
    expect(draft?.data.iban).toBe(record.iban);
    expect(draft?.data).not.toHaveProperty("id");
    expect(draft?.historyId).toBeUndefined();
    expect(draft?.id).toBeString();
  });
});

describe("supplier profile", () => {
  test("round-trips the supplier and forgets it when cleared", async () => {
    const db = freshDb();
    const supplier = {
      ...emptySupplier("CZ"),
      iban: "CZ6508000000192000145399",
      name: "Jana Nováková",
      vatPayer: false,
    };
    await saveProfile(db, { lastIssued: null, supplier });
    expect(await loadProfile(db)).toEqual({ lastIssued: null, supplier });
    await saveProfile(db, { lastIssued: null, supplier: null });
    expect(await loadProfile(db)).toBeNull();
  });

  test("keeps the last issued number without a supplier", async () => {
    const db = freshDb();
    const lastIssued = { issueDate: "2026-12-14", number: "2026-0013" };
    await saveProfile(db, { lastIssued, supplier: null });
    expect(await loadProfile(db)).toEqual({ lastIssued, supplier: null });
    await db.meta.put({ key: "lastIssuedInvoice", value: "{broken" });
    expect(await loadProfile(db)).toEqual({ lastIssued: null, supplier: null });
  });

  test("the draft keeps its invoice and mode", async () => {
    const db = freshDb();
    const invoice = newInvoice({
      lastNumber: "2026-0013",
      supplier: emptySupplier("SK"),
      today: "2026-12-14",
    });
    const draft = {
      data: toPaymentData(payment("3")),
      id: "d1",
      invoice,
      mode: "invoice" as const,
    };
    await saveDraft(db, draft);
    const loaded = await loadDraft(db);
    expect(loaded?.mode).toBe("invoice");
    expect(loaded?.invoice).toEqual(invoice);
  });
});

describe("history rows", () => {
  test("a save keeps an entry another tab added meanwhile", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    await savePayments(tabA, { history: [payment("1")] });
    adoptPayments(tabB, await loadPayments(tabB));
    await savePayments(tabB, { history: [payment("2"), payment("1")] });
    // Tab A never saw "2": deleting its own entry removes only "1".
    const stale = await savePayments(tabA, { history: [payment("3")] });
    expect(stale).toBe(true);
    const left = await loadPayments(tabB);
    expect(left?.history.map((entry) => entry.id).sort()).toEqual(["2", "3"]);
  });
});

describe("syncing tabs", () => {
  test("a task waits for the writes queued before it, and sees a write queued meanwhile", async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const write = createWriter("test", async (value: number) => {
      order.push(`save ${value}`);
      if (value === 1) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    });
    write(1);
    write.after(() => {
      order.push(`task, pending ${write.hasPending()}`);
      return Promise.resolve();
    });
    write(2);
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(order).toEqual(["save 1", "save 2", "task, pending false"]);
  });

  test("a read the store threw away does not let its next save delete another tab's entry", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    adoptPayments(tabA, await loadPayments(tabA));
    await savePayments(tabB, { history: [payment("2")] });
    // Tab A reads after tab B's message, but a change of its own came first.
    await loadPayments(tabA);
    await savePayments(tabA, { history: [payment("1")] });
    const left = await loadPayments(tabB);
    expect(left?.history.map((entry) => entry.id).sort()).toEqual(["1", "2"]);
  });

  test("a tab that missed another tab's Clear history does not write the entries back", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    await savePayments(tabA, { history: [payment("1"), payment("2")] });
    adoptPayments(tabB, await loadPayments(tabB));
    await savePayments(tabA, { clears: 1, history: [] });
    // Tab B still shows both and saves a new entry on top of them, then
    // another change before its reload.
    const stale = await savePayments(tabB, {
      history: [payment("3"), payment("1"), payment("2")],
    });
    expect(stale).toBe(true);
    expect(
      await savePayments(tabB, {
        history: [payment("4"), payment("3"), payment("1"), payment("2")],
      })
    ).toBe(true);
    const left = await loadPayments(tabA);
    expect(left?.history.map((entry) => entry.id)).toEqual(["4", "3"]);
  });

  test("a template another tab saved survives this tab's next save", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const config = structuredClone(DEFAULT_CUSTOMIZER_CONFIG);
    const template = (id: string) => ({ config, id, name: id });
    await saveDesigns(tabA, { config, templates: [template("a")] });
    adoptDesigns(tabB, await loadDesigns(tabB));
    await saveDesigns(tabA, {
      config,
      templates: [template("new"), template("a")],
    });
    await saveDesigns(tabB, {
      config: { ...config, centerText: "B" },
      templates: [template("a")],
    });
    const designs = await loadDesigns(tabA);
    expect(designs?.templates.map((entry) => entry.id).sort()).toEqual([
      "a",
      "new",
    ]);
    expect(designs?.config.centerText).toBe("B");
  });

  test("the last issued invoice number only moves forward", async () => {
    const db = freshDb();
    const later = { issueDate: "2026-12-10", number: "2026-0007" };
    const earlier = { issueDate: "2026-12-01", number: "2026-0003" };
    expect(await saveProfile(db, { lastIssued: later, supplier: null })).toBe(
      false
    );
    expect(await saveProfile(db, { lastIssued: earlier, supplier: null })).toBe(
      true
    );
    expect((await loadProfile(db))?.lastIssued).toEqual(later);
  });

  test("a stale tab's save keeps another tab's pin and logo", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const config = structuredClone(DEFAULT_CUSTOMIZER_CONFIG);
    await savePayments(tabA, { history: [payment("1"), payment("2")] });
    await saveDesigns(tabA, { config, templates: [] });
    adoptPayments(tabB, await loadPayments(tabB));
    adoptDesigns(tabB, await loadDesigns(tabB));
    adoptPayments(tabA, await loadPayments(tabA));
    adoptDesigns(tabA, await loadDesigns(tabA));
    await savePayments(tabA, {
      history: [payment("1", { name: "Nájom" }), payment("2")],
    });
    await saveDesigns(tabA, {
      config: { ...config, logo: LOGO },
      templates: [],
    });
    // Tab B has not read either change and saves one of its own.
    expect(
      await savePayments(tabB, {
        history: [payment("3"), payment("1"), payment("2")],
      })
    ).toBe(true);
    expect(
      await saveDesigns(tabB, {
        config,
        templates: [{ config, id: "t", name: "B" }],
      })
    ).toBe(true);
    // A second save before tab B reloads keeps them too.
    expect(
      await savePayments(tabB, {
        history: [payment("4"), payment("3"), payment("1"), payment("2")],
      })
    ).toBe(true);
    const history = await loadPayments(tabA);
    expect(history?.history.find((entry) => entry.id === "1")?.name).toBe(
      "Nájom"
    );
    expect(history?.history.map((entry) => entry.id)).toEqual([
      "4",
      "3",
      "1",
      "2",
    ]);
    const designs = await loadDesigns(tabA);
    expect(designs?.config.logo).toBe(LOGO);
    expect(designs?.templates.map((template) => template.id)).toEqual(["t"]);
  });

  test("Clear history removes entries this tab never saw", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    adoptPayments(tabB, await loadPayments(tabB));
    await savePayments(tabA, { history: [payment("2")] });
    await savePayments(tabB, { clears: 1, history: [] });
    expect(await loadPayments(tabA)).toBeNull();
  });

  test("removing the last entry shown keeps another tab's new one", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    await savePayments(tabB, { history: [payment("1")] });
    await savePayments(tabA, { history: [payment("2")] });
    expect(await savePayments(tabB, { history: [] })).toBe(true);
    const left = await loadPayments(tabA);
    expect(left?.history.map((entry) => entry.id)).toEqual(["2"]);
  });

  test("an entry this tab drops stays when another tab pinned it meanwhile", async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabA = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    const tabB = new QrPlatbyDb(name, { IDBKeyRange, indexedDB });
    await savePayments(tabA, { history: [payment("1"), payment("2")] });
    adoptPayments(tabA, await loadPayments(tabA));
    adoptPayments(tabB, await loadPayments(tabB));
    await savePayments(tabA, {
      history: [payment("1"), payment("2", { name: "Nájom" })],
    });
    // Tab B trims entry 2 (over the limit) without having seen the pin.
    expect(await savePayments(tabB, { history: [payment("1")] })).toBe(true);
    const left = await loadPayments(tabA);
    expect(left?.history.find((entry) => entry.id === "2")?.name).toBe("Nájom");
  });
});
