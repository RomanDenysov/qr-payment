import type { QrPlatbyDb } from "./db";
import { canonicalJson } from "./row-merge";
import type { SliceName } from "./save-status";
import { reportFailed, reportSaved, saveProblem } from "./save-status";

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
 * writes go before queued tasks. `onSaved` hears how each write ended: with
 * its error, or null.
 */
export function createWriter<T>(
  label: string,
  save: (data: T) => Promise<void>,
  onSaved?: (error: unknown) => void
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
      if (next) {
        onSaved?.(null);
      }
    } catch (error) {
      console.error(`[Storage] Failed to sync ${label}:`, error);
      if (next) {
        onSaved?.(error);
      }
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

export interface SliceStorage<Loaded, Saved> {
  /** Called with what the store took from storage, at load and after another tab's change. */
  adopt?: (db: QrPlatbyDb, data: Loaded | null) => void;
  /**
   * What the user would see of the data (null: storage is empty), in one
   * shape for what storage holds and what the store holds. While both give
   * the same, another tab changed nothing and the store is left alone.
   */
  content: (data: Loaded | Saved | null) => unknown;
  load: (db: QrPlatbyDb) => Promise<Loaded | null>;
  /** Resolves `true` when storage still differs from `data` (another tab's change won), so the store should read it again. */
  save: (db: QrPlatbyDb, data: Saved) => Promise<unknown>;
}

/** How a slice hears that other tabs changed it, and tells them it did. */
export interface TabSignals {
  announce: (label: string) => void;
  /** Calls `reload` when the slice may have changed in another tab. */
  onChange: (label: string, reload: () => void) => void;
}

/**
 * Loads a slice into its store, then keeps the two in step: saves what
 * changes here and reads again what another tab changed.
 */
export async function connectSlice<Loaded, Saved>(
  db: QrPlatbyDb,
  label: SliceName,
  binding: StoreBinding<Loaded, Saved>,
  { adopt, content, load, save }: SliceStorage<Loaded, Saved>,
  tabs: TabSignals
): Promise<void> {
  let dirty: boolean;
  try {
    const loaded = await load(db);
    dirty = binding.hydrate(loaded);
    adopt?.(db, loaded);
  } catch (error) {
    console.error(`[Storage] Failed to load ${label}:`, error);
    // Nothing of this slice is saved in this visit: a save could overwrite
    // what could not be read.
    reportFailed(label, "unavailable");
    return;
  }
  const { replace } = binding;
  let replacing = false;
  let reloadQueued = false;
  /** The last save failed, so the store holds something storage does not. */
  let unsaved = false;
  const reloadSoon = (): void => {
    if (replace && !reloadQueued) {
      reloadQueued = true;
      write.after(async () => {
        reloadQueued = false;
        await reload();
      });
    }
  };
  const write = createWriter(
    label,
    async (data: Saved) => {
      const stale = await save(db, data);
      if (replace) {
        tabs.announce(label);
      }
      if (stale === true) {
        reloadSoon();
      }
    },
    (error) => {
      unsaved = error !== null;
      if (error === null) {
        reportSaved(label);
      } else {
        reportFailed(label, saveProblem(error));
      }
    }
  );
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
    if (unsaved) {
      // Reading now would drop what could not be saved: try to save it again
      // instead. It merges with what other tabs wrote.
      write(binding.snapshot());
      return;
    }
    const loaded = await load(db);
    if (write.hasPending()) {
      // Changed here while reading: save that first, then read again.
      reloadSoon();
      return;
    }
    if (
      canonicalJson(content(loaded)) !==
      canonicalJson(content(binding.snapshot()))
    ) {
      replacing = true;
      try {
        replace(loaded);
      } finally {
        replacing = false;
      }
    }
    adopt?.(db, loaded);
  };
  if (replace) {
    tabs.onChange(label, reloadSoon);
  }
}
