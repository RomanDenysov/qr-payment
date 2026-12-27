import { electronicFormatIBAN } from "ibantools";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { requestPersistentStorage } from "@/features/storage/persist";
import type { AttachedInvoice } from "./draft";
import type { PaymentFormat } from "./format";
import { FORMAT_LABELS } from "./format";
import type {
  Currency,
  HistoryPayment,
  PaymentFormData,
  PaymentRecord,
} from "./schema";

interface PaymentHistoryState {
  history: PaymentRecord[];
  /** Counts Clear history, so storage deletes rows it never showed this page too. */
  historyClears: number;
  /** True once IndexedDB has answered, so an empty list means no history. */
  historyReady: boolean;
  preferredCurrency: Currency;
  preferredFormat: PaymentFormat;
}

interface PaymentHistoryActions {
  clearHistory: () => void;
  nameEntry: (id: string, name: string) => void;
  removeFromStorage: (id: string) => void;
  /**
   * Puts a payment on top of history. `ownedId` is the entry the same draft
   * saved before: it is updated in place unless the user named it meanwhile.
   * A payment equal to another entry moves that entry up instead. Returns the
   * id of the entry the draft now owns, or undefined when it matched one.
   */
  saveToHistory: (
    payment: HistoryPayment,
    ownedId?: string
  ) => string | undefined;
  setPreferredCurrency: (currency: Currency) => void;
  setPreferredFormat: (format: PaymentFormat) => void;
  unnameEntry: (id: string) => void;
}

/**
 * History lives in IndexedDB (features/storage), the payment being edited in
 * the draft store. Only the format and currency choice stays in localStorage,
 * read synchronously on first paint.
 */
const PREFS_STORAGE_KEY = "qrPayments.prefs.v1";
/** Before IndexedDB this key held everything. It is only read now. */
const LEGACY_STORAGE_KEY = "qrPayments.v1";
export const MAX_HISTORY_SIZE = 50;
const CURRENCIES: readonly Currency[] = ["EUR", "CZK"];

type PaymentHistoryStore = PaymentHistoryState & {
  actions: PaymentHistoryActions;
};

type Fingerprinted = PaymentFormData | HistoryPayment;

function fingerprintIban(payment: Fingerprinted): string {
  return electronicFormatIBAN(payment.iban) || payment.iban;
}

function fingerprintAmount(payment: Fingerprinted): string {
  return (payment.amount || 0).toFixed(2);
}

function fingerprintOptional(value: string | undefined): string {
  return value || "";
}

function fingerprintSymbols(payment: Fingerprinted): string[] {
  return [
    fingerprintOptional(payment.variableSymbol),
    fingerprintOptional(payment.specificSymbol),
    fingerprintOptional(payment.constantSymbol),
    fingerprintOptional(payment.recipientName),
    fingerprintOptional(payment.paymentNote),
  ];
}

/** Opt-in fields (see optional-fields.ts); unset ones collapse to "". */
function fingerprintExtras(payment: Fingerprinted): string[] {
  return [
    fingerprintOptional(payment.paymentDueDate),
    fingerprintOptional(payment.invoiceId),
    fingerprintOptional(payment.spaydReference),
    fingerprintOptional(payment.purposeCode),
    payment.instantPayment ? "ip" : "",
    fingerprintOptional(payment.periodicity),
    fingerprintOptional(payment.standingOrderDay),
    fingerprintOptional(payment.standingOrderLastDate),
  ];
}

function buildEpcFingerprint(
  payment: Fingerprinted,
  iban: string,
  amount: string
): string {
  return [
    "epc",
    iban,
    amount,
    fingerprintOptional(payment.bic),
    fingerprintOptional(payment.recipientName),
    fingerprintOptional(payment.paymentNote),
    ...fingerprintExtras(payment),
  ].join("|");
}

function buildSpaydFingerprint(
  payment: Fingerprinted,
  iban: string,
  amount: string
): string {
  return [
    "spayd",
    iban,
    amount,
    payment.currency ?? "CZK",
    ...fingerprintSymbols(payment),
    fingerprintOptional(payment.bic),
    ...fingerprintExtras(payment),
  ].join("|");
}

function buildBysquareFingerprint(
  payment: Fingerprinted,
  iban: string,
  amount: string
): string {
  return [
    "bysquare",
    iban,
    amount,
    payment.currency ?? "EUR",
    ...fingerprintSymbols(payment),
    fingerprintOptional(payment.bic),
    ...fingerprintExtras(payment),
  ].join("|");
}

function buildPaymentFingerprint(payment: Fingerprinted): string {
  const format = payment.format ?? "bysquare";
  const iban = fingerprintIban(payment);
  const amount = fingerprintAmount(payment);

  switch (format) {
    case "epc":
      return buildEpcFingerprint(payment, iban, amount);
    case "spayd":
      return buildSpaydFingerprint(payment, iban, amount);
    default:
      return buildBysquareFingerprint(payment, iban, amount);
  }
}

/**
 * Creates a fingerprint for deduplication based on payment-identifying fields.
 * Two payments with same fingerprint are considered duplicates. An invoice
 * counts whole: two invoices that differ in an item are two entries.
 */
export function getPaymentFingerprint(payment: Fingerprinted): string {
  const base = buildPaymentFingerprint(payment);
  const invoice = "invoice" in payment ? payment.invoice : undefined;
  return invoice ? `${base}|invoice|${JSON.stringify(invoice)}` : base;
}

/**
 * Finds an existing payment in history by fingerprint (not by ID).
 */
function findDuplicatePayment(
  history: PaymentRecord[],
  payment: Fingerprinted
): PaymentRecord | undefined {
  const fingerprint = getPaymentFingerprint(payment);
  return history.find((p) => getPaymentFingerprint(p) === fingerprint);
}

/** Pinned entries and issued invoices are never trimmed away. */
export function isKept(entry: PaymentRecord): boolean {
  return Boolean(entry.name || entry.invoice);
}

/**
 * Keeps the newest MAX_HISTORY_SIZE plain payments. Pinned entries and
 * invoices don't count and are never evicted, so many invoices cannot
 * crowd new payments out.
 */
export function trimHistory(history: PaymentRecord[]): PaymentRecord[] {
  let plain = 0;
  return history.filter((entry) => {
    if (isKept(entry)) {
      return true;
    }
    plain += 1;
    return plain <= MAX_HISTORY_SIZE;
  });
}

/** The history entry that holds the invoice with this number, if one does. */
export function findIssuedInvoice(
  history: PaymentRecord[],
  number: string
): PaymentRecord | undefined {
  const wanted = number.trim();
  return history.find((entry) => entry.invoice?.number.trim() === wanted);
}

/**
 * History keeps one entry per invoice number: the invoice as it was printed
 * last. The form warns before a PDF replaces an invoice for another customer.
 */
function saveInvoice(
  history: PaymentRecord[],
  payment: HistoryPayment,
  invoice: AttachedInvoice,
  createdAt: string,
  set: (state: Pick<PaymentHistoryState, "history">) => void
): string {
  const issued = findIssuedInvoice(history, invoice.number);
  const id = issued?.id ?? crypto.randomUUID();
  const rest = history.filter((entry) => entry !== issued);
  const record: PaymentRecord = {
    ...payment,
    createdAt,
    invoice,
    id,
    ...(issued?.name && { name: issued.name }),
  };
  set({ history: trimHistory([record, ...rest]) });
  return id;
}

/** The format and currency saved by the release before IndexedDB, so they survive the move to the new key. */
function readLegacyPreferences(): Partial<
  Pick<PaymentHistoryState, "preferredFormat" | "preferredCurrency">
> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    const state = raw
      ? (JSON.parse(raw) as { state?: Partial<PaymentHistoryState> }).state
      : undefined;
    // A value from an older release must not survive into format-keyed lookups.
    return {
      ...(state?.preferredFormat &&
        state.preferredFormat in FORMAT_LABELS && {
          preferredFormat: state.preferredFormat,
        }),
      ...(state?.preferredCurrency &&
        CURRENCIES.includes(state.preferredCurrency) && {
          preferredCurrency: state.preferredCurrency,
        }),
    };
  } catch {
    return {};
  }
}

function readHasPreferences(): boolean {
  try {
    return Boolean(
      window.localStorage.getItem(PREFS_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_STORAGE_KEY)
    );
  } catch {
    return false;
  }
}

// Read before the store is created: `persist` writes the defaults on the first
// change of any kind, after which every visitor looks like a returning one.
let hasPreferences = readHasPreferences();

/** Whether the user has picked a format or currency, now or on an earlier visit; first-visit defaults depend on it. */
export function hasStoredPreferences(): boolean {
  return hasPreferences;
}

export const paymentStore = create<PaymentHistoryStore>()(
  persist(
    (set, get) => ({
      history: [],
      historyClears: 0,
      historyReady: false,
      preferredFormat: "bysquare",
      preferredCurrency: "EUR",
      ...readLegacyPreferences(),
      actions: {
        saveToHistory: (payment, ownedId) => {
          const { history } = get();
          const createdAt = new Date().toISOString();
          if (payment.invoice) {
            return saveInvoice(
              history,
              payment,
              payment.invoice,
              createdAt,
              set
            );
          }
          const fingerprint = getPaymentFingerprint(payment);
          // A draft rewrites its own entry only while it is a plain payment:
          // an issued invoice never turns into one (an undo across the mode switch).
          const owned = history.find(
            (entry) => entry.id === ownedId && !entry.name && !entry.invoice
          );
          const duplicate = history.find(
            (entry) =>
              entry !== owned && getPaymentFingerprint(entry) === fingerprint
          );
          if (duplicate) {
            // The owned entry was a step on the way to a payment that already
            // exists, so it goes.
            const rest = history.filter(
              (entry) => entry !== duplicate && entry !== owned
            );
            set({ history: [{ ...duplicate, createdAt }, ...rest] });
            return;
          }
          const id = owned?.id ?? crypto.randomUUID();
          const rest = history.filter((entry) => entry !== owned);
          set({
            history: trimHistory([{ ...payment, createdAt, id }, ...rest]),
          });
          return id;
        },
        setPreferredFormat: (format: PaymentFormat) => {
          hasPreferences = true;
          set({ preferredFormat: format });
        },
        setPreferredCurrency: (currency: Currency) => {
          hasPreferences = true;
          set({ preferredCurrency: currency });
        },
        removeFromStorage: (id) =>
          set((state) => ({
            history: state.history.filter((p) => p.id !== id),
          })),
        clearHistory: () =>
          set((state) => ({
            history: [],
            historyClears: state.historyClears + 1,
          })),
        nameEntry: (id, name) => {
          set((state) => ({
            history: state.history.map((p) =>
              p.id === id ? { ...p, name } : p
            ),
          }));
          // A pinned payment is one the user wants to keep.
          requestPersistentStorage();
        },
        unnameEntry: (id) =>
          set((state) => ({
            history: state.history.map((p) =>
              p.id === id ? { ...p, name: undefined } : p
            ),
          })),
      },
    }),
    {
      name: PREFS_STORAGE_KEY,
      partialize: (state) => ({
        preferredFormat: state.preferredFormat,
        preferredCurrency: state.preferredCurrency,
      }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          console.error(
            "[PaymentStore] Failed to rehydrate from localStorage:",
            error
          );
        }
      },
    }
  )
);

/**
 * Takes what IndexedDB holds. A payment saved before it answered stays on
 * top of it. Returns whether such a change exists.
 */
export function hydratePayments(
  loaded: { history: PaymentRecord[] } | null
): boolean {
  const state = paymentStore.getState();
  const dirty = state.history.length > 0;
  if (!loaded) {
    return dirty;
  }
  const stored = loaded.history.filter(
    (entry) => !findDuplicatePayment(state.history, entry)
  );
  paymentStore.setState({
    history: trimHistory([...state.history, ...stored]),
  });
  return dirty;
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistPayments }) =>
      persistPayments({
        hydrate: hydratePayments,
        replace: (loaded) =>
          paymentStore.setState({ history: loaded?.history ?? [] }),
        snapshot: () => {
          const { history, historyClears } = paymentStore.getState();
          return { clears: historyClears, history };
        },
        subscribe: (save) =>
          paymentStore.subscribe((state, prev) => {
            if (state.history !== prev.history) {
              save({ clears: state.historyClears, history: state.history });
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[PaymentStore] Persistence did not start:", error);
    })
    .finally(() => paymentStore.setState({ historyReady: true }));
}

export const usePaymentHistory = () => paymentStore((state) => state.history);
export const useHistoryReady = () =>
  paymentStore((state) => state.historyReady);
export const usePreferredFormat = () =>
  paymentStore((state) => state.preferredFormat);
export const usePreferredCurrency = () =>
  paymentStore((state) => state.preferredCurrency);
export const usePaymentActions = () => paymentStore((state) => state.actions);
