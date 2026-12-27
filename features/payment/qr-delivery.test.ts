import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { CustomizerConfig } from "@/features/customizer/types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { EMPTY_PAYMENT } from "./draft";
import { draftStore } from "./draft-store";
import type { RenderedQr } from "./qr-delivery";
import type { PaymentFormData } from "./schema";
import { paymentStore } from "./store";

// Analytics refuses to run outside a browser.
const tracked: { name: string; properties: Record<string, unknown> }[] = [];
mock.module("@vercel/analytics", () => ({
  track: (name: string, properties: Record<string, unknown>) =>
    tracked.push({ name, properties }),
}));
const { qrKey, recordDelivery, settleDraft } = await import("./qr-delivery");

const history = () => paymentStore.getState().history;
const events = (name: string) => tracked.filter((event) => event.name === name);

const data = (extra: Partial<PaymentFormData> = {}): PaymentFormData => ({
  ...EMPTY_PAYMENT,
  iban: "SK3112000000198742637541",
  recipientName: "Ján Novák",
  ...extra,
});

/** The draft on screen as a drawn QR. */
function rendered(
  config: CustomizerConfig = DEFAULT_CUSTOMIZER_CONFIG
): RenderedQr {
  const { draft } = draftStore.getState();
  return {
    config,
    dataUrl: "",
    draftId: draft.id,
    // The draft's id keeps the tests from sharing a delivered key.
    key: `${draft.id}|${qrKey(draft.data, config)}`,
    payment: draft.data,
  };
}

beforeEach(() => {
  tracked.length = 0;
  paymentStore.setState({ history: [] });
  draftStore.getState().actions.load(data({ amount: 10 }));
});

describe("qrKey", () => {
  test("follows the payment and the design object", () => {
    const config = { ...DEFAULT_CUSTOMIZER_CONFIG };
    expect(qrKey(data(), config)).toBe(qrKey(data(), config));
    expect(qrKey(data({ amount: 1 }), config)).not.toBe(qrKey(data(), config));
    expect(qrKey(data(), { ...config })).not.toBe(qrKey(data(), config));
  });
});

describe("recordDelivery", () => {
  test("counts a QR once however often it leaves, and saves it", () => {
    recordDelivery("download", rendered());
    recordDelivery("copy", rendered());
    expect(events("qr_generated").map(({ properties }) => properties)).toEqual([
      {
        action: "download",
        currency: "EUR",
        fields_filled: 1,
        format: "bysquare",
        has_branding: false,
        has_logo: false,
        mode: "qr",
      },
    ]);
    expect(events("qr_valid")).toHaveLength(1);
    expect(history()).toHaveLength(1);
    expect(draftStore.getState().draft.historyId).toBe(history()[0]?.id);
  });

  test("a changed payment is another QR in the same history entry", () => {
    recordDelivery("download", rendered());
    draftStore.getState().actions.setField("amount", 12);
    recordDelivery("download", rendered());
    expect(events("qr_generated")).toHaveLength(2);
    expect(events("qr_valid")).toHaveLength(1);
    expect(history().map(({ amount }) => amount)).toEqual([12]);
  });

  test("tells whether the design is the user's own, never what is on it", () => {
    recordDelivery(
      "export",
      rendered({
        ...DEFAULT_CUSTOMIZER_CONFIG,
        centerText: "ZAPLAŤ",
        logo: "data:image/png;base64,AA",
      })
    );
    const [event] = events("qr_generated");
    expect(event?.properties).toMatchObject({
      has_branding: true,
      has_logo: true,
    });
    expect(JSON.stringify(tracked)).not.toContain("ZAPLAŤ");
  });

  test("a sample that is not the user's payment stays out of history", () => {
    recordDelivery("download", {
      ...rendered(),
      draftId: null,
      key: crypto.randomUUID(),
    });
    expect(events("qr_generated")).toHaveLength(1);
    expect(events("qr_valid")).toEqual([]);
    expect(history()).toEqual([]);
  });

  test("a QR of an earlier draft is saved without touching the one on screen", () => {
    const earlier = rendered();
    draftStore.getState().actions.load(data({ amount: 99 }));
    recordDelivery("share", earlier);
    expect(history().map(({ amount }) => amount)).toEqual([10]);
    expect(draftStore.getState().draft.historyId).toBeUndefined();
  });
});

describe("settleDraft", () => {
  test("saves a valid payment and does not count it as generated", () => {
    settleDraft(rendered());
    expect(history()).toHaveLength(1);
    expect(events("qr_generated")).toEqual([]);
  });

  test("ignores a QR of a draft that is gone", () => {
    const earlier = rendered();
    draftStore.getState().actions.load(data({ amount: 99 }));
    settleDraft(earlier);
    expect(history()).toEqual([]);
    expect(tracked).toEqual([]);
  });
});
