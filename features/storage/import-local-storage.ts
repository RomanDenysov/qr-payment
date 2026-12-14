import type {
  CustomizerConfig,
  CustomizerTemplate,
} from "@/features/customizer/types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import type { PaymentRecord } from "@/features/payment/schema";
import type { QrPlatbyDb } from "./db";
import { toDesignRows, writeDesignRows } from "./design-storage";
import { toPaymentRows, writePaymentRows } from "./payment-storage";

export const LEGACY_PAYMENTS_KEY = "qrPayments.v1";
export const LEGACY_CUSTOMIZER_KEY = "qrCustomizer.v1";
const LEGACY_STUDIO_KEY = "qrStudio.v1";
const LEGACY_BRANDING_KEY = "qrBranding.v1";
const IMPORT_FLAG = "localStorageImport";
const MAX_TEMPLATES = 30;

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
  if (customizer) {
    return {
      config: customizer.config ?? structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
      templates: customizer.templates ?? [],
    };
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
 * Copies what earlier releases kept in localStorage into IndexedDB, once per
 * browser. The flag is checked and set inside the same transaction, so two
 * tabs opening at once cannot both import. The localStorage keys are left in
 * place: a rollback to the previous release still finds its data.
 */
export async function importFromLocalStorage(
  db: QrPlatbyDb,
  storage: ReadableStorage
): Promise<void> {
  if (await db.meta.get(IMPORT_FLAG)) {
    return;
  }
  const payments = readPayments(storage);
  const designs = readDesigns(storage);
  const paymentRows = payments ? toPaymentRows(payments) : null;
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
      if (designRows) {
        await writeDesignRows(db, designRows);
      }
      await db.meta.put({ key: IMPORT_FLAG, value: new Date().toISOString() });
    }
  );
}
