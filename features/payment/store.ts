import { electronicFormatIBAN } from "ibantools";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PaymentFormat } from "./format";
import { FORMAT_LABELS } from "./format";
import type { Currency, PaymentFormData, PaymentRecord } from "./schema";

interface PaymentHistoryState {
  current: PaymentRecord | null;
  history: PaymentRecord[];
  /** `current` is a saved payment whose QR has not been rendered in this session yet. */
  needsQr: boolean;
  preferredCurrency: Currency;
  preferredFormat: PaymentFormat;
}

interface PaymentHistoryActions {
  clearCurrent: () => void;
  clearHistory: () => void;
  loadFromStorage: (id: string) => void;
  nameEntry: (id: string, name: string) => void;
  /** Fills the form with a payment from outside (the QR reader), without a QR or a history entry. */
  openInForm: (payment: PaymentFormData) => void;
  removeFromStorage: (id: string) => void;
  saveToStorage: () => void;
  setCurrent: (payment: PaymentRecord) => void;
  /** Attaches a rendered QR to the payment on screen, without touching history. */
  setCurrentQr: (id: string, qrDataUrl: string) => void;
  setPreferredCurrency: (currency: Currency) => void;
  setPreferredFormat: (format: PaymentFormat) => void;
  /** Gives up rendering the saved payment's QR (it failed), so it is not retried in a loop. */
  skipQrRestore: (id: string) => void;
  unnameEntry: (id: string) => void;
}

/**
 * History and the current payment live in IndexedDB (features/storage). Only
 * the format and currency choice stays in localStorage, read synchronously on
 * first paint.
 */
const PREFS_STORAGE_KEY = "qrPayments.prefs.v1";
/** Before IndexedDB this key held everything. It is only read now. */
const LEGACY_STORAGE_KEY = "qrPayments.v1";
const MAX_HISTORY_SIZE = 50;
const CURRENCIES: readonly Currency[] = ["EUR", "CZK"];

type PaymentHistoryStore = PaymentHistoryState & {
  actions: PaymentHistoryActions;
};

function fingerprintIban(payment: PaymentRecord): string {
  return electronicFormatIBAN(payment.iban) || payment.iban;
}

function fingerprintAmount(payment: PaymentRecord): string {
  return (payment.amount || 0).toFixed(2);
}

function fingerprintOptional(value: string | undefined): string {
  return value || "";
}

function fingerprintSymbols(payment: PaymentRecord): string[] {
  return [
    fingerprintOptional(payment.variableSymbol),
    fingerprintOptional(payment.specificSymbol),
    fingerprintOptional(payment.constantSymbol),
    fingerprintOptional(payment.recipientName),
    fingerprintOptional(payment.paymentNote),
  ];
}

/** Opt-in fields (see optional-fields.ts); unset ones collapse to "". */
function fingerprintExtras(payment: PaymentRecord): string[] {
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
  payment: PaymentRecord,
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
  payment: PaymentRecord,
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
  payment: PaymentRecord,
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

/**
 * Creates a fingerprint for deduplication based on payment-identifying fields.
 * Two payments with same fingerprint are considered duplicates.
 */
function getPaymentFingerprint(payment: PaymentRecord): string {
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
 * Finds an existing payment in history by fingerprint (not by ID).
 */
function findDuplicatePayment(
  history: PaymentRecord[],
  payment: PaymentRecord
): PaymentRecord | undefined {
  const fingerprint = getPaymentFingerprint(payment);
  return history.find((p) => getPaymentFingerprint(p) === fingerprint);
}

/**
 * Trims history to MAX_HISTORY_SIZE, but never evicts named (pinned) entries.
 */
function trimHistory(history: PaymentRecord[]): PaymentRecord[] {
  if (history.length <= MAX_HISTORY_SIZE) {
    return history;
  }
  const named = history.filter((p) => p.name);
  const unnamed = history.filter((p) => !p.name);
  return [...named, ...unnamed].slice(
    0,
    Math.max(MAX_HISTORY_SIZE, named.length)
  );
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

/** Whether this browser has used the generator before; first-visit defaults depend on it. */
export function hasStoredPreferences(): boolean {
  try {
    return Boolean(
      window.localStorage.getItem(PREFS_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_STORAGE_KEY)
    );
  } catch {
    return false;
  }
}

export const paymentStore = create<PaymentHistoryStore>()(
  persist(
    (set, get) => ({
      current: null,
      history: [],
      needsQr: false,
      preferredFormat: "bysquare",
      preferredCurrency: "EUR",
      ...readLegacyPreferences(),
      actions: {
        setCurrent: (payment: PaymentRecord) => {
          set({ current: payment, needsQr: false });

          const { history } = get();
          const duplicate = findDuplicatePayment(history, payment);

          if (duplicate) {
            const updatedPayment = {
              ...payment,
              id: duplicate.id,
              name: duplicate.name,
            };
            const filteredHistory = history.filter(
              (p) => p.id !== duplicate.id
            );
            set({
              history: trimHistory([updatedPayment, ...filteredHistory]),
              current: updatedPayment,
            });
          } else {
            set({
              history: trimHistory([payment, ...history]),
            });
          }
        },
        setCurrentQr: (id, qrDataUrl) =>
          set((state) =>
            state.current?.id === id
              ? { current: { ...state.current, qrDataUrl }, needsQr: false }
              : {}
          ),
        skipQrRestore: (id) =>
          set((state) => (state.current?.id === id ? { needsQr: false } : {})),
        setPreferredFormat: (format: PaymentFormat) => {
          set({ preferredFormat: format });
        },
        setPreferredCurrency: (currency: Currency) => {
          set({ preferredCurrency: currency });
        },
        saveToStorage: () => {
          const { current, history } = get();
          if (!current) {
            return;
          }
          const duplicate = findDuplicatePayment(history, current);
          if (!duplicate) {
            set({
              history: trimHistory([current, ...history]),
            });
          }
        },
        loadFromStorage: (id) => {
          const { history } = get();
          const payment = history.find((p) => p.id === id);
          if (payment) {
            set({
              current: payment,
              // Entries loaded from IndexedDB carry no image.
              needsQr: !payment.qrDataUrl,
              preferredFormat: payment.format ?? "bysquare",
              preferredCurrency: payment.currency ?? "EUR",
            });
          }
        },
        openInForm: (payment) =>
          set({
            current: {
              ...payment,
              id: crypto.randomUUID(),
              createdAt: new Date().toISOString(),
            },
            needsQr: false,
            preferredFormat: payment.format,
            preferredCurrency: payment.currency ?? "EUR",
          }),
        removeFromStorage: (id) =>
          set((state) => ({
            history: state.history.filter((p) => p.id !== id),
            current: state.current?.id === id ? null : state.current,
            needsQr: state.current?.id === id ? false : state.needsQr,
          })),
        clearHistory: () => set({ history: [] }),
        clearCurrent: () => set({ current: null, needsQr: false }),
        nameEntry: (id, name) =>
          set((state) => ({
            history: state.history.map((p) =>
              p.id === id ? { ...p, name } : p
            ),
          })),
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
 * Takes what IndexedDB holds. Anything generated or opened before it answered
 * (a QR made in the first milliseconds, a payment the reader opened before
 * navigating here) stays on top of it. Returns whether such a change exists.
 */
export function hydratePayments(
  loaded: {
    current: PaymentRecord | null;
    history: PaymentRecord[];
    needsQr: boolean;
  } | null
): boolean {
  const state = paymentStore.getState();
  const dirty = state.current !== null || state.history.length > 0;
  if (!loaded) {
    return dirty;
  }
  const stored = loaded.history.filter(
    (entry) => !findDuplicatePayment(state.history, entry)
  );
  paymentStore.setState({
    current: state.current ?? loaded.current,
    history: trimHistory([...state.history, ...stored]),
    needsQr: state.current ? state.needsQr : loaded.needsQr,
  });
  return dirty;
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistPayments }) =>
      persistPayments({
        hydrate: hydratePayments,
        snapshot: () => {
          const { current, history } = paymentStore.getState();
          return { current, history };
        },
        subscribe: (save) =>
          paymentStore.subscribe((state, prev) => {
            if (
              state.history !== prev.history ||
              state.current !== prev.current
            ) {
              save({ current: state.current, history: state.history });
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[PaymentStore] Persistence did not start:", error);
    });
}

export const useCurrentPayment = () => paymentStore((state) => state.current);
export const usePaymentHistory = () => paymentStore((state) => state.history);
export const useNeedsQr = () => paymentStore((state) => state.needsQr);
export const usePreferredFormat = () =>
  paymentStore((state) => state.preferredFormat);
export const usePreferredCurrency = () =>
  paymentStore((state) => state.preferredCurrency);
export const usePaymentActions = () => paymentStore((state) => state.actions);
