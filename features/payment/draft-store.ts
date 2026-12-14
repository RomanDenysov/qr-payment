import { create } from "zustand";
import {
  emptySupplier,
  formatForPayer,
  invoicePayment,
  latestIssued,
  newInvoice,
  nextInvoiceNumber,
  todayIso,
} from "@/features/invoice/invoice";
import { profileStore } from "@/features/invoice/profile-store";
import type { Invoice, IssuedNumber, Supplier } from "@/features/invoice/types";
import type { Draft, DraftField, DraftMode } from "./draft";
import {
  currencyForFormat,
  emptyDraft,
  filledFields,
  formatForIban,
  toPaymentData,
} from "./draft";
import type { PaymentFormat } from "./format";
import type { HistoryPayment, PaymentFormData, PaymentRecord } from "./schema";
import { getPaymentFingerprint, paymentStore } from "./store";

type Touched = Partial<Record<DraftField, true>>;

interface DraftState {
  actions: {
    /**
     * The user picks the format (or a link does): it stops following the
     * IBAN. With `remember` false the saved preference stays as it was.
     */
    chooseFormat: (format: PaymentFormat, remember?: boolean) => void;
    /** Empties the form for a new payment; format and currency stay. In invoice mode: a new invoice with the next number. */
    clear: () => void;
    /** A new invoice like an issued one: same customer and items, the next number, today's date. */
    copyInvoice: (record: PaymentRecord) => void;
    /**
     * Starts a new draft from a whole payment. Its filled fields show their
     * errors at once. A payment opened from history stays where it is in the
     * list until it is edited or used.
     */
    load: (
      payment: PaymentFormData | HistoryPayment | PaymentRecord,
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
    /** Plain QR or QR with an invoice. The first switch to an invoice starts one. */
    setMode: (mode: DraftMode) => void;
    /** Changes the invoice; the payment (account, amount, VS) follows it. */
    updateInvoice: (change: (invoice: Invoice) => Invoice) => void;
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

function touchedFor(data: PaymentFormData): Touched {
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

/** The supplier's own details from what the plain QR form holds: the account and name are theirs. */
function supplierFromPayment(data: PaymentFormData): Supplier {
  const country = data.iban.trim().toUpperCase().startsWith("CZ") ? "CZ" : "SK";
  return {
    ...emptySupplier(country),
    bic: data.bic ?? "",
    iban: data.iban,
    name: data.recipientName ?? "",
  };
}

/**
 * The number for a new invoice: after the one issued last (by issue date,
 * then number), skipping every number already in history. The last issued
 * number is also kept apart from history, so clearing history does not
 * start the series over.
 */
export function suggestInvoiceNumber(
  history: PaymentRecord[],
  today: string,
  lastIssued: IssuedNumber | null = null
): string {
  const issued = history.flatMap((entry) =>
    entry.invoice
      ? [
          {
            issueDate: entry.invoice.issueDate,
            number: entry.invoice.number.trim(),
          },
        ]
      : []
  );
  if (lastIssued) {
    issued.push({ ...lastIssued, number: lastIssued.number.trim() });
  }
  const used = new Set(issued.map((entry) => entry.number));
  return nextInvoiceNumber(latestIssued(issued)?.number, today, used);
}

function suggestedNumber(today: string): string {
  return suggestInvoiceNumber(
    paymentStore.getState().history,
    today,
    profileStore.getState().lastIssued
  );
}

function startInvoice(data: PaymentFormData): Invoice {
  const today = todayIso();
  return {
    ...newInvoice({
      lastNumber: undefined,
      supplier: profileStore.getState().supplier ?? supplierFromPayment(data),
      today,
    }),
    number: suggestedNumber(today),
  };
}

/**
 * The draft with this invoice: the payment follows it, in the format the
 * payer's bank reads unless the user picked one. EPC is euro only, so a
 * customer that brings EPC brings the euro with it.
 */
function withInvoice(draft: Draft, invoice: Invoice): Draft {
  const format = draft.formatChosen
    ? draft.data.format
    : formatForPayer(invoice);
  const next =
    format === "epc" && invoice.currency !== "EUR"
      ? { ...invoice, currency: "EUR" as const }
      : invoice;
  return {
    ...draft,
    data: invoicePayment(next, format),
    invoice: next,
    mode: "invoice",
  };
}

/** False while a format change should not become the stored preference. */
let rememberFormat = true;

export const draftStore = create<DraftState>()((set, get) => ({
  draft: newDraft(),
  ready: false,
  touched: {},
  actions: {
    chooseFormat: (format, remember = true) => {
      const { draft } = get();
      if (draft.mode === "invoice" && draft.invoice) {
        // The invoice keeps its currency; only EPC insists on the euro.
        set({
          draft: withInvoice(
            { ...draft, data: { ...draft.data, format }, formatChosen: true },
            draft.invoice
          ),
        });
        return;
      }
      rememberFormat = remember;
      try {
        set((state) => ({
          draft: { ...withFormat(state.draft, format), formatChosen: true },
        }));
      } finally {
        rememberFormat = true;
      }
    },
    clear: () => {
      const { draft } = get();
      const { format, currency } = draft.data;
      // A fresh start: the next IBAN picks the format again.
      const fresh = emptyDraft(format, currency ?? "EUR");
      set({
        draft:
          draft.mode === "invoice"
            ? withInvoice(fresh, startInvoice(draft.data))
            : fresh,
        touched: {},
      });
    },
    copyInvoice: (record) => {
      const { invoice } = record;
      if (!invoice) {
        return;
      }
      const today = todayIso();
      const fresh = emptyDraft(record.format, record.currency ?? "EUR");
      set({
        draft: withInvoice(fresh, {
          ...invoice,
          deliveryDate: "",
          issueDate: today,
          number: suggestedNumber(today),
          supplier: profileStore.getState().supplier ?? invoice.supplier,
          vsOverride: "",
        }),
        touched: {},
      });
    },
    load: (payment, options) => {
      const invoice = "invoice" in payment ? payment.invoice : undefined;
      if (invoice) {
        // The payment as the invoice derives it, so the two cannot disagree.
        // History keeps one entry per invoice number, so sending it again
        // updates that entry without the draft owning it.
        const data = invoicePayment(invoice, toPaymentData(payment).format);
        set({
          draft: {
            data,
            formatChosen: data.format !== formatForPayer(invoice),
            id: crypto.randomUUID(),
            invoice,
            mode: "invoice",
          },
          touched: touchedFor(data),
        });
        return;
      }
      const data = toPaymentData(payment);
      const suggested = formatForIban(data.iban);
      // Opening a payment is no preference for the next one.
      rememberFormat = false;
      try {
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
      } finally {
        rememberFormat = true;
      }
    },
    markReachedValid: (draftId) =>
      set((state) =>
        state.draft.id === draftId && !state.draft.reachedValid
          ? { draft: { ...state.draft, reachedValid: true } }
          : {}
      ),
    restore: (draft) => {
      const supplier = draft.invoice?.supplier;
      if (
        supplier &&
        draft.id === get().draft.id &&
        supplier !== get().draft.invoice?.supplier
      ) {
        // Undoing a change to the supplier undoes it for the next invoice too.
        profileStore.getState().actions.setSupplier(supplier);
      }
      set({ draft, touched: touchedFor(draft.data) });
    },
    setField: (field, value) =>
      set((state) => ({
        draft: {
          ...state.draft,
          data: { ...state.draft.data, [field]: value },
        },
      })),
    setFields: (fields) =>
      set((state) => ({
        draft: { ...state.draft, data: { ...state.draft.data, ...fields } },
        touched: { ...state.touched, ...touchedFor(toPaymentData(fields)) },
      })),
    setIban: (iban) => {
      const { data, formatChosen } = get().draft;
      const format = formatChosen ? null : formatForIban(iban);
      if (!format || format === data.format) {
        set((state) => ({
          draft: { ...state.draft, data: { ...state.draft.data, iban } },
        }));
        return;
      }
      // The IBAN picked the format, not the user: it is no preference.
      rememberFormat = false;
      try {
        set((state) => {
          const draft = withFormat(
            { ...state.draft, data: { ...state.draft.data, iban } },
            format
          );
          // SPAYD forced CZK; a Slovak account is in euro. A currency the
          // user set for PAY by square is never touched here.
          return format === "bysquare" && state.draft.data.format === "spayd"
            ? { draft: { ...draft, data: { ...draft.data, currency: "EUR" } } }
            : { draft };
        });
      } finally {
        rememberFormat = true;
      }
    },
    setFormat: (format, remember = true) => {
      rememberFormat = remember;
      try {
        set((state) => ({ draft: withFormat(state.draft, format) }));
      } finally {
        rememberFormat = true;
      }
    },
    setMode: (mode) => {
      const { draft } = get();
      if ((draft.mode ?? "qr") === mode) {
        return;
      }
      // The entry the draft owns stays what it is: an invoice is not
      // rewritten into a plain payment, nor a payment into an invoice.
      const unlinked = { ...draft, historyId: undefined };
      if (mode === "qr") {
        set({
          draft: {
            ...unlinked,
            mode: "qr",
            // The invoice's payment is not saved again on its own until it changes.
            savedFingerprint: getPaymentFingerprint(draft.data),
          },
        });
        return;
      }
      set({
        draft: withInvoice(
          { ...unlinked, formatChosen: false, savedFingerprint: undefined },
          draft.invoice ?? startInvoice(draft.data)
        ),
      });
    },
    updateInvoice: (change) => {
      const { draft } = get();
      if (!draft.invoice) {
        return;
      }
      const next = change(draft.invoice);
      if (next.supplier !== draft.invoice.supplier) {
        profileStore.getState().actions.setSupplier(next.supplier);
      }
      set({ draft: withInvoice(draft, next) });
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

const initialDraft = draftStore.getState().draft;

/**
 * Takes the draft IndexedDB holds. A draft edited before it answered (typed
 * in the first milliseconds, opened from the reader on another page) wins.
 * Returns whether such a change exists.
 */
export function hydrateDraft(loaded: Draft | null): boolean {
  const state = draftStore.getState();
  const dirty = state.draft !== initialDraft;
  if (loaded && !dirty) {
    // The restored draft may hold a format a link asked for: not a choice.
    rememberFormat = false;
    try {
      draftStore.setState({ draft: loaded, touched: touchedFor(loaded.data) });
    } finally {
      rememberFormat = true;
    }
  }
  return dirty;
}

if (typeof window !== "undefined") {
  // The chosen format and currency seed the next empty draft and the next visit.
  draftStore.subscribe((state, prev) => {
    // An invoice's format follows its customer: no preference either.
    if (!rememberFormat || state.draft.mode === "invoice") {
      return;
    }
    const { format, currency } = state.draft.data;
    const prefs = paymentStore.getState();
    if (format !== prev.draft.data.format && prefs.preferredFormat !== format) {
      prefs.actions.setPreferredFormat(format);
    }
    if (
      currency &&
      currency !== prev.draft.data.currency &&
      prefs.preferredCurrency !== currency
    ) {
      prefs.actions.setPreferredCurrency(currency);
    }
  });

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
