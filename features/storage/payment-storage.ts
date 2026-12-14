import type { PaymentRecord } from "@/features/payment/schema";
import type { PaymentDraft, QrPlatbyDb, StoredPayment } from "./db";

export interface PaymentData {
  current: PaymentRecord | null;
  history: PaymentRecord[];
}

export interface LoadedPayments extends PaymentData {
  /** The payment on screen had a QR before the reload: render it again. */
  needsQr: boolean;
}

interface PaymentRows {
  draft: PaymentDraft | null;
  payments: StoredPayment[];
}

function withoutQr({
  qrDataUrl: _qrDataUrl,
  ...record
}: PaymentRecord): Omit<PaymentRecord, "qrDataUrl"> {
  return record;
}

export function toPaymentRows({ current, history }: PaymentData): PaymentRows {
  return {
    draft: current
      ? {
          hadQr: Boolean(current.qrDataUrl),
          id: "current",
          payment: withoutQr(current),
        }
      : null,
    payments: history.map((record, position) => ({
      ...withoutQr(record),
      position,
    })),
  };
}

/** Call inside a transaction over `payments` and `drafts`. */
export async function writePaymentRows(
  db: QrPlatbyDb,
  rows: PaymentRows
): Promise<void> {
  await db.payments.clear();
  await db.payments.bulkPut(rows.payments);
  if (rows.draft) {
    await db.drafts.put(rows.draft);
  } else {
    await db.drafts.delete("current");
  }
}

export async function savePayments(
  db: QrPlatbyDb,
  data: PaymentData
): Promise<void> {
  const rows = toPaymentRows(data);
  await db.transaction("rw", db.payments, db.drafts, () =>
    writePaymentRows(db, rows)
  );
}

export async function loadPayments(
  db: QrPlatbyDb
): Promise<LoadedPayments | null> {
  const [rows, draft] = await db.transaction("r", db.payments, db.drafts, () =>
    Promise.all([db.payments.toArray(), db.drafts.get("current")])
  );
  if (rows.length === 0 && !draft) {
    return null;
  }
  const history = rows
    .sort((a, b) => a.position - b.position)
    .map(({ position: _position, ...record }) => record);
  return {
    current: draft ? { ...draft.payment } : null,
    history,
    needsQr: draft?.hadQr ?? false,
  };
}
