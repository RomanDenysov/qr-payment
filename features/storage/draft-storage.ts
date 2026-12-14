import type { Draft } from "@/features/payment/draft";
import { toPaymentData } from "@/features/payment/draft";
import type { QrPlatbyDb, StoredDraft } from "./db";

export function toDraftRow(draft: Draft): StoredDraft {
  return {
    draftId: draft.id,
    formatChosen: draft.formatChosen,
    historyId: draft.historyId,
    id: "current",
    invoice: draft.invoice,
    mode: draft.mode,
    payment: draft.data,
    reachedValid: draft.reachedValid,
    savedFingerprint: draft.savedFingerprint,
  };
}

/** Call inside a transaction over `drafts`. */
export async function writeDraftRow(
  db: QrPlatbyDb,
  row: StoredDraft
): Promise<void> {
  await db.drafts.put(row);
}

export async function saveDraft(db: QrPlatbyDb, draft: Draft): Promise<void> {
  await db.drafts.put(toDraftRow(draft));
}

export async function loadDraft(db: QrPlatbyDb): Promise<Draft | null> {
  const row = await db.drafts.get("current");
  if (!row) {
    return null;
  }
  // An older row holds the generated payment, which is also in history and
  // not this draft's own entry.
  if (!row.draftId) {
    return { data: toPaymentData(row.payment), id: crypto.randomUUID() };
  }
  return {
    data: toPaymentData(row.payment),
    formatChosen: row.formatChosen,
    historyId: row.historyId,
    id: row.draftId,
    invoice: row.invoice,
    mode: row.mode,
    reachedValid: row.reachedValid,
    savedFingerprint: row.savedFingerprint,
  };
}
