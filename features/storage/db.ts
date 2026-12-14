import type { DexieOptions, EntityTable } from "dexie";
import Dexie from "dexie";
import type { CustomizerConfig } from "@/features/customizer/types";
import type { PaymentFormData, PaymentRecord } from "@/features/payment/schema";

/** A history entry. The QR image is never stored: it is rendered from the payment and the current design. */
export type StoredPayment = Omit<PaymentRecord, "qrDataUrl"> & {
  /** Index in the history list, which is not plain createdAt order: trimming keeps named entries on top. */
  position: number;
};

/** The payment being edited. A row written before the draft store (December 2026) has only `payment`, a history record. */
export interface StoredDraft {
  draftId?: string;
  formatChosen?: boolean;
  historyId?: string;
  id: "current";
  payment: PaymentFormData | Omit<PaymentRecord, "qrDataUrl">;
  reachedValid?: boolean;
  savedFingerprint?: string;
}

/** A design with its logo moved out to `assets`, so templates that share a logo share one copy. */
export type StoredConfig = Omit<CustomizerConfig, "logo"> & {
  logoAssetId: string | null;
};

export interface StoredDesign {
  config: StoredConfig;
  /** "current" for the design in use, otherwise a template id. */
  id: string;
  kind: "current" | "template";
  name?: string;
  position: number;
}

/**
 * A logo, stored once however many designs use it. Kept as the original
 * string (a PNG data URL or SVG text, at most 10 KB after compressLogo), so
 * it comes back exactly as it went in.
 */
export interface StoredAsset {
  data: string;
  /** SHA-256 of `data`, hex. */
  id: string;
}

export interface MetaEntry {
  key: string;
  value: string;
}

export class QrPlatbyDb extends Dexie {
  payments!: EntityTable<StoredPayment, "id">;
  drafts!: EntityTable<StoredDraft, "id">;
  designs!: EntityTable<StoredDesign, "id">;
  assets!: EntityTable<StoredAsset, "id">;
  meta!: EntityTable<MetaEntry, "key">;

  /** Tests pass their own name and an in-memory indexedDB. */
  constructor(name = "qr-platby", options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      assets: "id",
      designs: "id, kind",
      drafts: "id",
      meta: "key",
      payments: "id, createdAt",
    });
  }
}

let instance: QrPlatbyDb | null = null;

export function getDb(): QrPlatbyDb {
  instance ??= new QrPlatbyDb();
  return instance;
}

export function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}
