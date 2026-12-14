import type {
  CustomizerConfig,
  CustomizerTemplate,
} from "@/features/customizer/types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { toPaymentData } from "@/features/payment/draft";
import type { PaymentRecord } from "@/features/payment/schema";
import type { QrPlatbyDb } from "./db";
import { toDesignRows, writeDesignRows } from "./design-storage";
import { writeDraftRow } from "./draft-storage";
import { toPaymentRows, writePaymentRows } from "./payment-storage";

export const LEGACY_PAYMENTS_KEY = "qrPayments.v1";
export const LEGACY_CUSTOMIZER_KEY = "qrCustomizer.v1";
const LEGACY_STUDIO_KEY = "qrStudio.v1";
const LEGACY_BRANDING_KEY = "qrBranding.v1";
const IMPORT_FLAG = "localStorageImport";
const MAX_TEMPLATES = 30;

type LegacyStorage = Pick<Storage, "getItem" | "removeItem" | "setItem">;
type ReadableStorage = Pick<Storage, "getItem">;

interface LegacyBrandingTemplate {
  config: {
    bgColor?: string;
    centerText?: string;
    centerTextBold?: boolean;
    centerTextFont?: CustomizerConfig["centerTextFont"];
    centerTextSize?: CustomizerConfig["centerTextSize"];
    dotStyle?: CustomizerConfig["dotStyle"];
    fgColor?: string;
    logo?: string | null;
  };
  id: string;
  name: string;
}

/** The `state` of a zustand persist entry, or null when missing or unreadable. */
function readPersisted<T>(storage: ReadableStorage, key: string): T | null {
  const raw = storage.getItem(key);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { state?: T };
    return parsed.state ?? null;
  } catch (error) {
    console.error(`[Storage] Unreadable ${key}, not imported:`, error);
    return null;
  }
}

function isRecord(value: unknown): value is PaymentRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PaymentRecord).id === "string" &&
    typeof (value as PaymentRecord).iban === "string"
  );
}

function readPayments(storage: ReadableStorage) {
  const state = readPersisted<{ current?: unknown; history?: unknown }>(
    storage,
    LEGACY_PAYMENTS_KEY
  );
  if (!state) {
    return null;
  }
  return {
    current: isRecord(state.current) ? state.current : null,
    history: Array.isArray(state.history) ? state.history.filter(isRecord) : [],
  };
}

function brandingToCustomizer(
  src: LegacyBrandingTemplate["config"]
): CustomizerConfig {
  const base = structuredClone(DEFAULT_CUSTOMIZER_CONFIG);
  return {
    ...base,
    bgFill: { color: src.bgColor ?? "#ffffff", kind: "solid" },
    centerText: src.centerText ?? "",
    centerTextBold: src.centerTextBold ?? base.centerTextBold,
    centerTextFont: src.centerTextFont ?? base.centerTextFont,
    centerTextSize: src.centerTextSize ?? base.centerTextSize,
    dotStyle: src.dotStyle ?? base.dotStyle,
    fgFill: { color: src.fgColor ?? "#000000", kind: "solid" },
    logo: src.logo ?? null,
  };
}

function mergeTemplates(
  ...sources: CustomizerTemplate[][]
): CustomizerTemplate[] {
  const seen = new Set<string>();
  const merged: CustomizerTemplate[] = [];
  for (const list of sources) {
    for (const template of list) {
      if (seen.has(template.id) || merged.length >= MAX_TEMPLATES) {
        continue;
      }
      seen.add(template.id);
      merged.push(template);
    }
  }
  return merged;
}

/**
 * qrCustomizer.v1, or before it the separate studio and branding stores. Field
 * defaults for older configs are filled in by the customizer store on load.
 */
function readDesigns(storage: ReadableStorage) {
  const customizer = readPersisted<{
    config?: CustomizerConfig;
    templates?: CustomizerTemplate[];
  }>(storage, LEGACY_CUSTOMIZER_KEY);
  // A key that exists but does not parse still means the older stores were
  // superseded; falling back to them would bring back years-old designs.
  if (storage.getItem(LEGACY_CUSTOMIZER_KEY) !== null) {
    return customizer
      ? {
          config:
            customizer.config ?? structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
          templates: customizer.templates ?? [],
        }
      : null;
  }
  const studio = readPersisted<{
    config?: CustomizerConfig;
    templates?: CustomizerTemplate[];
  }>(storage, LEGACY_STUDIO_KEY);
  const branding =
    readPersisted<{ templates?: LegacyBrandingTemplate[] }>(
      storage,
      LEGACY_BRANDING_KEY
    )?.templates ?? [];
  if (!(studio || branding.length)) {
    return null;
  }
  return {
    config: studio?.config ?? structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
    templates: mergeTemplates(
      studio?.templates ?? [],
      branding.map((template) => ({
        config: brandingToCustomizer(template.config),
        id: template.id,
        name: template.name,
      }))
    ),
  };
}

/**
 * Leaves only the format and currency in qrPayments.v1. Its history (IBANs,
 * names, QR images) is in IndexedDB now, and "Clear history" promises the
 * data is gone, so no second copy may stay behind. Runs on every start, in
 * case a tab still on the old release wrote it again.
 */
function stripLegacyPayments(storage: LegacyStorage): void {
  const raw = storage.getItem(LEGACY_PAYMENTS_KEY);
  if (!raw) {
    return;
  }
  try {
    const parsed = JSON.parse(raw) as {
      state?: Record<string, unknown>;
      version?: number;
    };
    const state = parsed.state ?? {};
    if (!("history" in state || "current" in state)) {
      return;
    }
    storage.setItem(
      LEGACY_PAYMENTS_KEY,
      JSON.stringify({
        state: {
          preferredCurrency: state.preferredCurrency,
          preferredFormat: state.preferredFormat,
        },
        version: parsed.version ?? 0,
      })
    );
  } catch {
    storage.removeItem(LEGACY_PAYMENTS_KEY);
  }
}

/**
 * Copies what earlier releases kept in localStorage into IndexedDB, once per
 * browser. The flag is checked and set inside the same transaction, so two
 * tabs opening at once cannot both import. Payment data then leaves
 * localStorage (see stripLegacyPayments); the design keys stay, so a
 * rollback still finds its designs.
 */
export async function importFromLocalStorage(
  db: QrPlatbyDb,
  storage: LegacyStorage
): Promise<void> {
  if (!(await db.meta.get(IMPORT_FLAG))) {
    await copyToIndexedDb(db, storage);
  }
  stripLegacyPayments(storage);
}

async function copyToIndexedDb(
  db: QrPlatbyDb,
  storage: ReadableStorage
): Promise<void> {
  const payments = readPayments(storage);
  const designs = readDesigns(storage);
  const paymentRows = payments ? toPaymentRows(payments) : null;
  // The payment that was on screen becomes the draft, without an id of its
  // own: it is also in history, and editing it must not rewrite that entry.
  const draftRow = payments?.current
    ? { id: "current" as const, payment: toPaymentData(payments.current) }
    : null;
  const designRows = designs ? await toDesignRows(designs) : null;

  await db.transaction(
    "rw",
    [db.payments, db.drafts, db.designs, db.assets, db.meta],
    async () => {
      if (await db.meta.get(IMPORT_FLAG)) {
        return;
      }
      if (paymentRows) {
        await writePaymentRows(db, paymentRows);
      }
      if (draftRow) {
        await writeDraftRow(db, draftRow);
      }
      if (designRows) {
        await writeDesignRows(db, designRows);
      }
      await db.meta.put({ key: IMPORT_FLAG, value: new Date().toISOString() });
    }
  );
}
