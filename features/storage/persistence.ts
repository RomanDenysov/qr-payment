import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import type { Draft } from "@/features/payment/draft";
import type { QrPlatbyDb } from "./db";
import { canUseIndexedDb, getDb } from "./db";
import type { DesignData } from "./design-storage";
import { adoptDesigns, loadDesigns, saveDesigns } from "./design-storage";
import { loadDraft, saveDraft } from "./draft-storage";
import { importFromLocalStorage } from "./import-local-storage";
import type { PaymentData } from "./payment-storage";
import {
  adoptPayments,
  loadPayments,
  savePayments,
  withoutQr,
} from "./payment-storage";
import { requestPersistentStorage } from "./persist";
import type { ProfileData } from "./profile-storage";
import { adoptProfile, loadProfile, saveProfile } from "./profile-storage";
import type { SliceName } from "./save-status";
import { reportUnavailable } from "./save-status";
import type { SliceStorage, StoreBinding, TabSignals } from "./slice-sync";
import { connectSlice } from "./slice-sync";

let opened: Promise<QrPlatbyDb | null> | null = null;

/** Opens the database and imports localStorage data from older releases, once per page. */
function openStorage(): Promise<QrPlatbyDb | null> {
  opened ??= (async () => {
    if (!canUseIndexedDb()) {
      reportUnavailable();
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
    reportUnavailable();
    return null;
  });
  return opened;
}

/**
 * Tells other tabs of this site that a slice changed in storage, so they
 * read it again instead of showing (and later saving) an old copy.
 */
const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("qr-platby-storage");

const browserTabs: TabSignals = {
  announce: (label) => channel?.postMessage(label),
  onChange: (label, reload) => {
    channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.data === label) {
        reload();
      }
    });
    // A tab frozen in the background or kept in the back-forward cache misses
    // messages: it reads again when it is shown.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        reload();
      }
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        reload();
      }
    });
  },
};

async function connect<Loaded, Saved>(
  label: SliceName,
  binding: StoreBinding<Loaded, Saved>,
  storage: SliceStorage<Loaded, Saved>
): Promise<void> {
  const db = await openStorage();
  if (db) {
    await connectSlice(db, label, binding, storage, browserTabs);
  }
}

export const paymentSlice: SliceStorage<PaymentData, PaymentData> = {
  adopt: adoptPayments,
  content: (data) => data?.history.map(withoutQr) ?? [],
  load: loadPayments,
  save: savePayments,
};

/** The draft is not kept in step with other tabs: each tab edits its own. */
const draftSlice: SliceStorage<Draft, Draft> = {
  content: (data) => data,
  load: loadDraft,
  save: saveDraft,
};

export const designSlice: SliceStorage<DesignData, DesignData> = {
  adopt: adoptDesigns,
  content: (data) =>
    data ?? { config: DEFAULT_CUSTOMIZER_CONFIG, templates: [] },
  load: loadDesigns,
  save: saveDesigns,
};

export const profileSlice: SliceStorage<ProfileData, ProfileData> = {
  adopt: adoptProfile,
  content: (data) => data ?? { lastIssued: null, supplier: null },
  load: loadProfile,
  save: saveProfile,
};

export function persistPayments(
  binding: StoreBinding<PaymentData, PaymentData>
): Promise<void> {
  return connect("payments", binding, paymentSlice);
}

export function persistDesigns(
  binding: StoreBinding<DesignData, DesignData>
): Promise<void> {
  return connect("designs", binding, designSlice);
}

export function persistDraft(
  binding: StoreBinding<Draft, Draft>
): Promise<void> {
  return connect("draft", binding, draftSlice);
}

export function persistProfile(
  binding: StoreBinding<ProfileData, ProfileData>
): Promise<void> {
  return connect("profile", binding, profileSlice);
}
