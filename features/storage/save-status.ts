import { create } from "zustand";

/** The parts of the user's data that are saved apart from each other. */
export type SliceName = "payments" | "draft" | "designs" | "profile";

/**
 * Why data is not being saved: the browser has no room left for it, storage
 * cannot be opened or read (private mode, blocked or damaged), or a write
 * failed in some other way.
 */
export type SaveProblem = "quota" | "unavailable" | "error";

export interface SaveFailure {
  /** When the slice last failed to save, in epoch milliseconds. */
  failedAt: number;
  reason: SaveProblem;
  /** When it was saved again after that, or null while it still is not. */
  recoveredAt: number | null;
}

interface SaveStatus {
  failures: Partial<Record<SliceName, SaveFailure>>;
  /** IndexedDB could not be opened, so nothing is saved during this visit. */
  unavailable: boolean;
}

export const saveStatusStore = create<SaveStatus>()(() => ({
  failures: {},
  unavailable: false,
}));

const UNAVAILABLE_ERRORS = new Set([
  "DatabaseClosedError",
  "MissingAPIError",
  "OpenFailedError",
]);

/** Dexie wraps the browser's error: in `inner`, and per row in `failures` of a bulk write. */
interface MaybeWrapped {
  failures?: unknown[];
  inner?: unknown;
  name?: string;
}

function causes(error: unknown): string[] {
  if (!error || typeof error !== "object") {
    return [];
  }
  const { failures, inner, name } = error as MaybeWrapped;
  return [
    name ?? "",
    ...(inner === error ? [] : causes(inner)),
    ...(Array.isArray(failures) ? failures.flatMap(causes) : []),
  ];
}

export function saveProblem(error: unknown): SaveProblem {
  const names = causes(error);
  if (names.includes("QuotaExceededError")) {
    return "quota";
  }
  return names.some((name) => UNAVAILABLE_ERRORS.has(name))
    ? "unavailable"
    : "error";
}

export function reportUnavailable(): void {
  saveStatusStore.setState({ unavailable: true });
}

export function reportFailed(slice: SliceName, reason: SaveProblem): void {
  saveStatusStore.setState(({ failures }) => ({
    failures: {
      ...failures,
      [slice]: { failedAt: Date.now(), reason, recoveredAt: null },
    },
  }));
}

/** A slice was saved. Only the first save after a failure changes anything. */
export function reportSaved(slice: SliceName): void {
  const { failures } = saveStatusStore.getState();
  const failure = failures[slice];
  if (failure && failure.recoveredAt === null) {
    saveStatusStore.setState({
      failures: {
        ...failures,
        [slice]: { ...failure, recoveredAt: Date.now() },
      },
    });
  }
}

/** What keeps data from being saved right now, the reason that affects most first. Null while all is saved. */
export function currentProblem({
  failures,
  unavailable,
}: SaveStatus): SaveProblem | null {
  if (unavailable) {
    return "unavailable";
  }
  const open = Object.values(failures)
    .filter((failure) => failure.recoveredAt === null)
    .map((failure) => failure.reason);
  const order: SaveProblem[] = ["unavailable", "quota", "error"];
  return order.find((reason) => open.includes(reason)) ?? null;
}

export const useSaveProblem = () => saveStatusStore(currentProblem);
/** The last failure of one slice, also after it recovered; undefined when it never failed. */
export const useSaveFailure = (slice: SliceName) =>
  saveStatusStore((state) => state.failures[slice]);
