import { create } from "zustand";
import { emptySupplier } from "./invoice";
import type { Supplier, SupplierCountry } from "./types";

interface ProfileState {
  actions: {
    /** Remembers the supplier as the user last typed it, for the next invoice. */
    setSupplier: (supplier: Supplier) => void;
  };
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
    setSupplier: (supplier) => set({ supplier }),
  },
  ready: false,
  supplier: null,
}));

export function hydrateProfile(loaded: Supplier | null): boolean {
  const { supplier } = profileStore.getState();
  if (supplier) {
    return true;
  }
  if (loaded) {
    profileStore.setState({ supplier: normalizeSupplier(loaded) });
  }
  return false;
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistProfile }) =>
      persistProfile({
        hydrate: hydrateProfile,
        snapshot: () => profileStore.getState().supplier,
        subscribe: (save) =>
          profileStore.subscribe((state, prev) => {
            if (state.supplier !== prev.supplier) {
              save(state.supplier);
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[ProfileStore] Persistence did not start:", error);
    })
    .finally(() => profileStore.setState({ ready: true }));
}
