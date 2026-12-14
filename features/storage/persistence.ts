import type { Supplier } from "@/features/invoice/types";
import type { Draft } from "@/features/payment/draft";
import type { QrPlatbyDb } from "./db";
import { canUseIndexedDb, getDb } from "./db";
import type { DesignData } from "./design-storage";
import { loadDesigns, saveDesigns } from "./design-storage";
import { loadDraft, saveDraft } from "./draft-storage";
import { importFromLocalStorage } from "./import-local-storage";
import type { PaymentData } from "./payment-storage";
import { loadPayments, savePayments } from "./payment-storage";
import { loadProfile, saveProfile } from "./profile-storage";

/**
 * How a store hands itself to this module. The stores import this file
 * lazily and pass themselves in, so it never imports a store back.
 */
export interface StoreBinding<Loaded, Saved> {
  /**
   * Takes what storage holds (null when empty). Returns true when the store
   * also holds something storage lacks, made before it answered, so it is
   * saved right away instead of at the next change.
   */
  hydrate: (data: Loaded | null) => boolean;
  /** The persisted slice as the store holds it now. */
  snapshot: () => Saved;
  /** Calls `save` with the persisted slice whenever it changes. */
  subscribe: (save: (data: Saved) => void) => void;
}

let opened: Promise<QrPlatbyDb | null> | null = null;

/** Opens the database and imports localStorage data from older releases, once per page. */
function openStorage(): Promise<QrPlatbyDb | null> {
  opened ??= (async () => {
    if (!canUseIndexedDb()) {
      return null;
    }
    const db = getDb();
    await importFromLocalStorage(db, window.localStorage);
    return db;
  })().catch((error: unknown) => {
    console.error("[Storage] IndexedDB unavailable, nothing is saved:", error);
    return null;
  });
  return opened;
}

/**
 * Saves the latest value, one write at a time. Changes that arrive while a
 * write runs collapse into one more write with the newest value.
 */
export function createWriter<T>(
  label: string,
  save: (data: T) => Promise<void>
): (data: T) => void {
  let pending: { data: T } | null = null;
  let busy = false;
  const writeNext = async (): Promise<void> => {
    const next = pending;
    pending = null;
    if (!next) {
      busy = false;
      return;
    }
    try {
      await save(next.data);
    } catch (error) {
      console.error(`[Storage] Failed to save ${label}:`, error);
    }
    return writeNext();
  };
  return (data) => {
    pending = { data };
    if (!busy) {
      busy = true;
      writeNext();
    }
  };
}

async function connect<Loaded, Saved>(
  label: string,
  binding: StoreBinding<Loaded, Saved>,
  load: (db: QrPlatbyDb) => Promise<Loaded | null>,
  save: (db: QrPlatbyDb, data: Saved) => Promise<void>
): Promise<void> {
  const db = await openStorage();
  if (!db) {
    return;
  }
  let dirty: boolean;
  try {
    dirty = binding.hydrate(await load(db));
  } catch (error) {
    console.error(`[Storage] Failed to load ${label}:`, error);
    return;
  }
  const write = createWriter(label, (data: Saved) => save(db, data));
  binding.subscribe(write);
  if (dirty) {
    write(binding.snapshot());
  }
}

export function persistPayments(
  binding: StoreBinding<PaymentData, PaymentData>
): Promise<void> {
  return connect("payments", binding, loadPayments, savePayments);
}

export function persistDesigns(
  binding: StoreBinding<DesignData, DesignData>
): Promise<void> {
  return connect("designs", binding, loadDesigns, saveDesigns);
}

export function persistDraft(
  binding: StoreBinding<Draft, Draft>
): Promise<void> {
  return connect("draft", binding, loadDraft, saveDraft);
}

export function persistProfile(
  binding: StoreBinding<Supplier, Supplier | null>
): Promise<void> {
  return connect("profile", binding, loadProfile, saveProfile);
}
