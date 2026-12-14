import { track } from "@vercel/analytics";
import type { CustomizerConfig } from "@/features/customizer/types";
import {
  DEFAULT_CUSTOMIZER_CONFIG,
  fillPrimaryColor,
} from "@/features/customizer/types";
import { pingStats } from "@/lib/stats-ping";
import { draftStore } from "./draft-store";
import type { HistoryPayment, PaymentFormData } from "./schema";
import { getPaymentFingerprint, paymentStore } from "./store";

/** A QR as it was rendered: the payment and design it shows. */
export interface RenderedQr {
  config: CustomizerConfig;
  dataUrl: string;
  /** The draft it was rendered from, or null for a sample payment that is not the user's. */
  draftId: string | null;
  key: string;
  payment: PaymentFormData;
}

export type DeliveryAction =
  | "download"
  | "export"
  | "copy"
  | "share"
  | "link"
  /** The QR went out printed on an invoice PDF. */
  | "invoice";

const configIds = new WeakMap<CustomizerConfig, number>();
let nextConfigId = 0;

/** Same payment and the same design object give the same key. */
export function qrKey(
  payment: PaymentFormData,
  config: CustomizerConfig
): string {
  let id = configIds.get(config);
  if (id === undefined) {
    id = nextConfigId;
    nextConfigId += 1;
    configIds.set(config, id);
  }
  return `${id}|${JSON.stringify(payment)}`;
}

function hasBranding(cfg: CustomizerConfig): boolean {
  const defaults = DEFAULT_CUSTOMIZER_CONFIG;
  return (
    fillPrimaryColor(cfg.fgFill) !== fillPrimaryColor(defaults.fgFill) ||
    fillPrimaryColor(cfg.bgFill) !== fillPrimaryColor(defaults.bgFill) ||
    cfg.fgFill.kind !== "solid" ||
    cfg.bgFill.kind !== "solid" ||
    cfg.centerText !== defaults.centerText ||
    cfg.frame.enabled
  );
}

function countFilledFields(payment: PaymentFormData): number {
  return [
    payment.variableSymbol,
    payment.specificSymbol,
    payment.constantSymbol,
    payment.recipientName,
    payment.paymentNote,
    payment.bic,
    payment.paymentDueDate,
    payment.invoiceId,
    payment.spaydReference,
    payment.purposeCode,
    payment.instantPayment,
    payment.periodicity,
  ].filter(Boolean).length;
}

/**
 * The first time a draft reaches a working code: how many people get that
 * far. The mark is kept with the draft, so a reload does not count it again.
 */
function recordValid(qr: RenderedQr): void {
  const { draft, actions } = draftStore.getState();
  if (!qr.draftId || draft.id !== qr.draftId || draft.reachedValid) {
    return;
  }
  actions.markReachedValid(qr.draftId);
  track("qr_valid", {
    currency: qr.payment.currency ?? "EUR",
    format: qr.payment.format,
  });
}

/**
 * Saves the payment to history under the draft that produced it: the first
 * save creates an entry, later ones update it while the draft keeps changing.
 * In invoice mode the entry carries the invoice as it is now.
 */
export function saveDraftToHistory(
  draftId: string,
  payment: PaymentFormData
): void {
  const { draft, actions } = draftStore.getState();
  const own = draft.id === draftId;
  const record: HistoryPayment =
    own && draft.mode === "invoice" && draft.invoice
      ? { ...payment, invoice: draft.invoice }
      : payment;
  const ownedId = own ? draft.historyId : undefined;
  const historyId = paymentStore
    .getState()
    .actions.saveToHistory(record, ownedId);
  actions.setSaved(draftId, historyId, getPaymentFingerprint(record));
}

/**
 * The draft's QR stayed valid for a moment: count it, and keep the payment in
 * history unless that payment is already saved or the user removed it. An
 * invoice goes to history only when it leaves the page (its PDF, its QR): a
 * half-typed invoice is not issued and must not take up its number.
 */
export function settleDraft(qr: RenderedQr): void {
  const { draft } = draftStore.getState();
  if (!qr.draftId || draft.id !== qr.draftId) {
    return;
  }
  recordValid(qr);
  if (draft.mode === "invoice") {
    return;
  }
  if (draft.savedFingerprint !== getPaymentFingerprint(qr.payment)) {
    saveDraftToHistory(qr.draftId, qr.payment);
  }
}

const deliveredKeys = new Set<string>();

/**
 * A QR left the page: downloaded, exported, copied, shared or sent as a link.
 * The first time per QR it counts as generated (analytics and the public
 * counter), and the payment goes to history.
 */
export function recordDelivery(action: DeliveryAction, qr: RenderedQr): void {
  recordValid(qr);
  if (!deliveredKeys.has(qr.key)) {
    deliveredKeys.add(qr.key);
    track("qr_generated", {
      action,
      currency: qr.payment.currency ?? "EUR",
      fields_filled: countFilledFields(qr.payment),
      format: qr.payment.format,
      has_branding: hasBranding(qr.config),
      has_logo: qr.config.logo !== null,
    });
    pingStats();
  }
  if (qr.draftId) {
    saveDraftToHistory(qr.draftId, qr.payment);
  }
}
