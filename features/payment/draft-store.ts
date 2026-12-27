import { create } from "zustand";
import type { Draft, DraftField } from "./draft";
import {
  currencyForFormat,
  emptyDraft,
  filledFields,
  formatForIban,
  toPaymentData,
} from "./draft";
import type { PaymentFormat } from "./format";
import type { PaymentFormData } from "./schema";
import { getPaymentFingerprint, paymentStore } from "./store";

type Touched = Partial<Record<DraftField, true>>;

interface DraftState {
  actions: {
    /**
     * The user picks the format (or a link does): it stops following the
     * IBAN. With `remember` false the saved preference stays as it was.
     */
    chooseFormat: (format: PaymentFormat, remember?: boolean) => void;
    /** Empties the form for a new payment; format and currency stay. */
    clear: () => void;
    /**
     * Starts a new draft from a whole payment. Its filled fields show their
     * errors at once. A payment opened from history stays where it is in the
     * list until it is edited or used. An invoice does not come this way
     * (openFromHistory in features/invoice), so the type refuses one.
     */
    load: (
      payment: PaymentFormData & { invoice?: never },
      options?: { fromHistory?: boolean }
    ) => void;
    /** The draft reached a working QR and was counted. */
    markReachedValid: (draftId: string) => void;
    /** Puts a draft back as it was (undo). */
    restore: (draft: Draft) => void;
    setField: <K extends DraftField>(
      field: K,
      value: PaymentFormData[K]
    ) => void;
    setFields: (fields: Partial<PaymentFormData>) => void;
    /** Sets the IBAN; a valid one also picks the format, unless the user chose one. */
    setIban: (iban: string) => void;
    /**
     * The user removed history entries: one by id, or all of them. A draft
     * that owned a removed entry lets go of it, and its payment stays out of
     * history until it changes.
     */
    forgetHistory: (removedId?: string) => void;
    /**
     * Switches the format and the currency it forces. With `remember` false
     * (a format a link asked for) the saved preference stays as it was.
     */
    setFormat: (format: PaymentFormat, remember?: boolean) => void;
    /** The draft's payment went to history: the entry it owns now, if any, and what was saved. */
    setSaved: (
      draftId: string,
      historyId: string | undefined,
      fingerprint: string
    ) => void;
    /** Marks a field as visited, so its error shows. */
    touch: (field: DraftField) => void;
  };
  draft: Draft;
  /** IndexedDB has answered (or is unavailable), so the draft on screen is the saved one. */
  ready: boolean;
  /** Fields the user has left or that came filled; only their errors are shown. Not persisted. */
  touched: Touched;
}

/** A payment that came filled shows the errors of its filled fields at once. */
export function touchedFor(data: PaymentFormData): Touched {
  return Object.fromEntries(
    filledFields(data).map((field) => [field, true])
  ) as Touched;
}

/** The draft in another format, with the currency that format forces. */
function withFormat(draft: Draft, format: PaymentFormat): Draft {
  return {
    ...draft,
    data: {
      ...draft.data,
      currency: currencyForFormat(format, draft.data.currency ?? "EUR"),
      format,
    },
  };
}

function newDraft(): Draft {
  const { preferredFormat, preferredCurrency } = paymentStore.getState();
  return emptyDraft(preferredFormat, preferredCurrency);
}

/**
 * The user's own choice of format and currency seeds the next empty draft and
 * the next visit. Only the actions that carry such a choice call this: a
 * format that came from the IBAN, a link or an opened payment is no
 * preference, and neither is an invoice's, which follows its customer.
 */
function rememberChoice(previous: Draft, next: Draft): void {
  if (next.mode === "invoice") {
    return;
  }
  const { format, currency } = next.data;
  const prefs = paymentStore.getState();
  if (format !== previous.data.format && prefs.preferredFormat !== format) {
    prefs.actions.setPreferredFormat(format);
  }
  if (
    currency &&
    currency !== previous.data.currency &&
    prefs.preferredCurrency !== currency
  ) {
    prefs.actions.setPreferredCurrency(currency);
  }
}

export const draftStore = create<DraftState>()((set, get) => ({
  draft: newDraft(),
  ready: false,
  touched: {},
  actions: {
    chooseFormat: (format, remember = true) => {
      const { draft } = get();
      const next = { ...withFormat(draft, format), formatChosen: true };
      set({ draft: next });
      if (remember) {
        rememberChoice(draft, next);
      }
    },
    clear: () => {
      const { format, currency } = get().draft.data;
      // A fresh start: the next IBAN picks the format again.
      set({ draft: emptyDraft(format, currency ?? "EUR"), touched: {} });
    },
    load: (payment, options) => {
      const data = toPaymentData(payment);
      const suggested = formatForIban(data.iban);
      set({
        draft: {
          data,
          // A payment whose format differs from what its IBAN suggests
          // keeps that format when the IBAN is edited; any other follows it.
          formatChosen: suggested !== null && suggested !== data.format,
          id: crypto.randomUUID(),
          savedFingerprint: options?.fromHistory
            ? getPaymentFingerprint(data)
            : undefined,
        },
        touched: touchedFor(data),
      });
    },
    markReachedValid: (draftId) =>
      set((state) =>
        state.draft.id === draftId && !state.draft.reachedValid
          ? { draft: { ...state.draft, reachedValid: true } }
          : {}
      ),
    restore: (draft) => {
      const previous = get().draft;
      set({ draft, touched: touchedFor(draft.data) });
      rememberChoice(previous, draft);
    },
    setField: (field, value) => {
      const { draft } = get();
      const next = { ...draft, data: { ...draft.data, [field]: value } };
      set({ draft: next });
      rememberChoice(draft, next);
    },
    setFields: (fields) => {
      const { draft, touched } = get();
      const next = { ...draft, data: { ...draft.data, ...fields } };
      set({
        draft: next,
        touched: { ...touched, ...touchedFor(toPaymentData(fields)) },
      });
      rememberChoice(draft, next);
    },
    setIban: (iban) => {
      const { draft } = get();
      const edited = { ...draft, data: { ...draft.data, iban } };
      const format = draft.formatChosen ? null : formatForIban(iban);
      if (!format || format === draft.data.format) {
        set({ draft: edited });
        return;
      }
      const next = withFormat(edited, format);
      // SPAYD forced CZK; a Slovak account is in euro. A currency the
      // user set for PAY by square is never touched here.
      set({
        draft:
          format === "bysquare" && draft.data.format === "spayd"
            ? { ...next, data: { ...next.data, currency: "EUR" } }
            : next,
      });
    },
    setFormat: (format, remember = true) => {
      const { draft } = get();
      const next = withFormat(draft, format);
      set({ draft: next });
      if (remember) {
        rememberChoice(draft, next);
      }
    },
    forgetHistory: (removedId) =>
      set((state) => {
        const { draft } = state;
        if (removedId !== undefined && draft.historyId !== removedId) {
          return {};
        }
        return {
          draft: {
            ...draft,
            historyId: undefined,
            savedFingerprint: getPaymentFingerprint(draft.data),
          },
        };
      }),
    setSaved: (draftId, historyId, fingerprint) =>
      set((state) =>
        state.draft.id === draftId
          ? {
              draft: {
                ...state.draft,
                historyId,
                savedFingerprint: fingerprint,
              },
            }
          : {}
      ),
    touch: (field) =>
      set((state) =>
        state.touched[field]
          ? {}
          : { touched: { ...state.touched, [field]: true } }
      ),
  },
}));

/**
 * Takes the draft IndexedDB holds. A draft edited before it answered (typed
 * in the first milliseconds, opened from the reader on another page) wins.
 * Returns whether such a change exists.
 */
export function hydrateDraft(loaded: Draft | null): boolean {
  const state = draftStore.getState();
  const dirty = state.draft !== draftStore.getInitialState().draft;
  if (loaded && !dirty) {
    draftStore.setState({ draft: loaded, touched: touchedFor(loaded.data) });
  }
  return dirty;
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistDraft }) =>
      persistDraft({
        hydrate: hydrateDraft,
        snapshot: () => draftStore.getState().draft,
        subscribe: (save) =>
          draftStore.subscribe((state, prev) => {
            if (state.draft !== prev.draft) {
              save(state.draft);
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[DraftStore] Persistence did not start:", error);
    })
    .finally(() => draftStore.setState({ ready: true }));
}

export const useDraft = () => draftStore((state) => state.draft);
export const useDraftData = () => draftStore((state) => state.draft.data);
export const useDraftTouched = () => draftStore((state) => state.touched);
export const useDraftReady = () => draftStore((state) => state.ready);
export const useDraftActions = () => draftStore((state) => state.actions);
export const useDraftMode = () =>
  draftStore((state) => state.draft.mode ?? "qr");
export const useDraftInvoice = () => draftStore((state) => state.draft.invoice);
