import { describe, expect, test } from "bun:test";
import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import type { PaymentRecord } from "@/features/payment/schema";
import { hydratePayments, paymentStore } from "@/features/payment/store";
import { QrPlatbyDb } from "./db";
import { loadDesigns, saveDesigns } from "./design-storage";
import { importFromLocalStorage } from "./import-local-storage";
import { loadPayments, savePayments } from "./payment-storage";
import { createWriter } from "./persistence";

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
  test("moves history, the current payment and designs, without images", async () => {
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
    expect(payments?.current?.id).toBe("2");
    expect(payments?.current?.qrDataUrl).toBeUndefined();
    expect(payments?.needsQr).toBe(true);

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
    await savePayments(db, { current: null, history: [] });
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
  test("keeps what happened before IndexedDB answered on top", () => {
    const opened = payment("9", { amount: 99 });
    paymentStore.setState({
      current: opened,
      history: [payment("1")],
      needsQr: false,
    });
    const dirty = hydratePayments({
      current: payment("5"),
      history: [payment("1"), payment("5")],
      needsQr: true,
    });
    expect(dirty).toBe(true);
    const state = paymentStore.getState();
    expect(state.current?.id).toBe("9");
    expect(state.needsQr).toBe(false);
    expect(state.history.map((p) => p.id)).toEqual(["1", "5"]);
  });

  test("an untouched store takes storage as it is and needs no save", () => {
    paymentStore.setState({ current: null, history: [], needsQr: false });
    expect(
      hydratePayments({
        current: payment("5"),
        history: [payment("5")],
        needsQr: true,
      })
    ).toBe(false);
    expect(paymentStore.getState().needsQr).toBe(true);
    paymentStore.setState({ current: null, history: [], needsQr: false });
    expect(hydratePayments(null)).toBe(false);
  });
});
