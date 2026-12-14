import type { Draft } from "@/features/payment/draft";
import type { QrPlatbyDb } from "./db";
import { canUseIndexedDb, getDb } from "./db";
import type { DesignData } from "./design-storage";
import { adoptDesigns, loadDesigns, saveDesigns } from "./design-storage";
import { loadDraft, saveDraft } from "./draft-storage";
import { importFromLocalStorage } from "./import-local-storage";
import type { PaymentData } from "./payment-storage";
import { adoptPayments, loadPayments, savePayments } from "./payment-storage";
import { requestPersistentStorage } from "./persist";
import type { ProfileData } from "./profile-storage";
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
  /**
   * Takes what storage holds after another tab changed it, as it is. The
   * store's change is not saved back. A store without it is not kept in
   * step with other tabs.
   */
  replace?: (data: Loaded | null) => void;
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
    if (window.matchMedia("(display-mode: standalone)").matches) {
      // Installed as an app: the user means to come back to its data.
      requestPersistentStorage();
    }
    return db;
  })().catch((error: unknown) => {
    console.error("[Storage] IndexedDB unavailable, nothing is saved:", error);
    return null;
  });
  return opened;
}

export interface Writer<T> {
  /** Runs `task` once the writes queued so far are done. */
  after: (task: () => Promise<void>) => void;
  /** A write is queued that has not started yet. */
  hasPending: () => boolean;
  (data: T): void;
}

/**
 * Saves the latest value, one write at a time. Changes that arrive while a
 * write runs collapse into one more write with the newest value. Queued
 * writes go before queued tasks.
 */
export function createWriter<T>(
  label: string,
  save: (data: T) => Promise<void>
): Writer<T> {
  let pending: { data: T } | null = null;
  const tasks: (() => Promise<void>)[] = [];
  let busy = false;
  const run = async (): Promise<void> => {
    const next = pending;
    pending = null;
    const task = next ? undefined : tasks.shift();
    if (!(next || task)) {
      busy = false;
      return;
    }
    try {
      await (next ? save(next.data) : task?.());
    } catch (error) {
      console.error(`[Storage] Failed to sync ${label}:`, error);
    }
    return run();
  };
  const kick = () => {
    if (!busy) {
      busy = true;
      run();
    }
  };
  const write = (data: T) => {
    pending = { data };
    kick();
  };
  return Object.assign(write, {
    after: (task: () => Promise<void>) => {
      tasks.push(task);
      kick();
    },
    hasPending: () => pending !== null,
  });
}

/**
 * Tells other tabs of this site that a slice changed in storage, so they
 * read it again instead of showing (and later saving) an old copy.
 */
const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("qr-platby-storage");

interface SliceStorage<Loaded, Saved> {
  /** Called with what the store took from storage, at load and after another tab's change. */
  adopt?: (db: QrPlatbyDb, data: Loaded | null) => void;
  load: (db: QrPlatbyDb) => Promise<Loaded | null>;
  /** Resolves `true` when storage still differs from `data` (another tab's change won), so the store should read it again. */
  save: (db: QrPlatbyDb, data: Saved) => Promise<unknown>;
}

async function connect<Loaded, Saved>(
  label: string,
  binding: StoreBinding<Loaded, Saved>,
  { adopt, load, save }: SliceStorage<Loaded, Saved>
): Promise<void> {
  const db = await openStorage();
  if (!db) {
    return;
  }
  let dirty: boolean;
  try {
    const loaded = await load(db);
    dirty = binding.hydrate(loaded);
    adopt?.(db, loaded);
  } catch (error) {
    console.error(`[Storage] Failed to load ${label}:`, error);
    return;
  }
  const { replace } = binding;
  let replacing = false;
  let reloadQueued = false;
  const reloadSoon = (): void => {
    if (replace && !reloadQueued) {
      reloadQueued = true;
      write.after(async () => {
        reloadQueued = false;
        await reload();
      });
    }
  };
  const write = createWriter(label, async (data: Saved) => {
    const stale = await save(db, data);
    if (replace) {
      channel?.postMessage(label);
    }
    if (stale === true) {
      reloadSoon();
    }
  });
  binding.subscribe((data) => {
    if (!replacing) {
      write(data);
    }
  });
  if (dirty) {
    write(binding.snapshot());
  }
  const reload = async (): Promise<void> => {
    if (!replace) {
      return;
    }
    const loaded = await load(db);
    if (write.hasPending()) {
      // Changed here while reading: save that first, then read again.
      reloadSoon();
      return;
    }
    if (JSON.stringify(loaded) !== JSON.stringify(binding.snapshot())) {
      replacing = true;
      try {
        replace(loaded);
      } finally {
        replacing = false;
      }
    }
    adopt?.(db, loaded);
  };
  if (!replace) {
    return;
  }
  channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (event.data === label) {
      reloadSoon();
    }
  });
  // A tab frozen in the background or kept in the back-forward cache misses
  // messages: it reads again when it is shown.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      reloadSoon();
    }
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      reloadSoon();
    }
  });
}

export function persistPayments(
  binding: StoreBinding<PaymentData, PaymentData>
): Promise<void> {
  return connect("payments", binding, {
    adopt: adoptPayments,
    load: loadPayments,
    save: savePayments,
  });
}

export function persistDesigns(
  binding: StoreBinding<DesignData, DesignData>
): Promise<void> {
  return connect("designs", binding, {
    adopt: adoptDesigns,
    load: loadDesigns,
    save: saveDesigns,
  });
}

export function persistDraft(
  binding: StoreBinding<Draft, Draft>
): Promise<void> {
  return connect("draft", binding, { load: loadDraft, save: saveDraft });
}

export function persistProfile(
  binding: StoreBinding<ProfileData, ProfileData>
): Promise<void> {
  return connect("profile", binding, { load: loadProfile, save: saveProfile });
}
