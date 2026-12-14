import { create } from "zustand";
import type { ProfileData } from "@/features/storage/profile-storage";
import { emptySupplier, latestIssued } from "./invoice";
import type { IssuedNumber, Supplier, SupplierCountry } from "./types";

interface ProfileState {
  actions: {
    /** An invoice left the page as a PDF: the next number follows it unless a later one exists. */
    recordIssued: (issued: IssuedNumber) => void;
    /** Remembers the supplier as the user last typed it, for the next invoice. */
    setSupplier: (supplier: Supplier) => void;
  };
  /** The last invoice issued in this browser; survives clearing history. */
  lastIssued: IssuedNumber | null;
  /** IndexedDB has answered, so a missing profile means there is none. */
  ready: boolean;
  supplier: Supplier | null;
}

/** A row from an older release gets the fields it lacks, and a country the generator knows. */
export function normalizeSupplier(stored: Partial<Supplier>): Supplier {
  const country: SupplierCountry = stored.country === "CZ" ? "CZ" : "SK";
  const supplier = { ...emptySupplier(country), ...stored, country };
  if (typeof supplier.vatPayer !== "boolean") {
    supplier.vatPayer = null;
  }
  return supplier;
}

/**
 * The supplier's own details: name, address, IČO, register entry and
 * account. Typed once, kept in IndexedDB in this browser only, and copied
 * into every new invoice. An invoice keeps the copy it was issued with.
 */
export const profileStore = create<ProfileState>()((set) => ({
  actions: {
    recordIssued: (issued) =>
      set((state) => ({
        lastIssued:
          latestIssued(
            state.lastIssued ? [state.lastIssued, issued] : [issued]
          ) ?? issued,
      })),
    setSupplier: (supplier) => set({ supplier }),
  },
  lastIssued: null,
  ready: false,
  supplier: null,
}));

function snapshot(): ProfileData {
  const { lastIssued, supplier } = profileStore.getState();
  return { lastIssued, supplier };
}

export function hydrateProfile(loaded: ProfileData | null): boolean {
  const { lastIssued, supplier } = profileStore.getState();
  const issued = [lastIssued, loaded?.lastIssued].filter(
    (entry): entry is IssuedNumber => Boolean(entry)
  );
  profileStore.setState({
    lastIssued: latestIssued(issued) ?? null,
    supplier:
      supplier ??
      (loaded?.supplier ? normalizeSupplier(loaded.supplier) : null),
  });
  // Typed or issued before IndexedDB answered: save it now.
  return Boolean(supplier || lastIssued);
}

/** Takes the profile another tab saved. */
export function replaceProfile(loaded: ProfileData | null): void {
  profileStore.setState({
    lastIssued: loaded?.lastIssued ?? null,
    supplier: loaded?.supplier ? normalizeSupplier(loaded.supplier) : null,
  });
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistProfile }) =>
      persistProfile({
        hydrate: hydrateProfile,
        replace: replaceProfile,
        snapshot,
        subscribe: (save) =>
          profileStore.subscribe((state, prev) => {
            if (
              state.supplier !== prev.supplier ||
              state.lastIssued !== prev.lastIssued
            ) {
              save(snapshot());
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[ProfileStore] Persistence did not start:", error);
    })
    .finally(() => profileStore.setState({ ready: true }));
}
