import type { PaymentRecord } from "@/features/payment/schema";
import type { QrPlatbyDb, StoredPayment } from "./db";

export interface PaymentData {
  history: PaymentRecord[];
}

function withoutQr({
  qrDataUrl: _qrDataUrl,
  ...record
}: PaymentRecord): Omit<PaymentRecord, "qrDataUrl"> {
  return record;
}

export function toPaymentRows({ history }: PaymentData): StoredPayment[] {
  return history.map((record, position) => ({
    ...withoutQr(record),
    position,
  }));
}

/**
 * Entry ids this page has read or written. A save deletes only the ones it
 * no longer holds, so an entry another tab added meanwhile (an invoice just
 * issued there) survives this tab's next save.
 */
const known = new WeakMap<QrPlatbyDb, Set<string>>();

/** Call inside a transaction over `payments`. */
export async function writePaymentRows(
  db: QrPlatbyDb,
  rows: StoredPayment[]
): Promise<void> {
  const ids = new Set(rows.map((row) => row.id));
  const dropped = [...(known.get(db) ?? [])].filter((id) => !ids.has(id));
  await db.payments.bulkDelete(dropped);
  await db.payments.bulkPut(rows);
  known.set(db, ids);
}

export async function savePayments(
  db: QrPlatbyDb,
  data: PaymentData
): Promise<void> {
  const rows = toPaymentRows(data);
  await db.transaction("rw", db.payments, () => writePaymentRows(db, rows));
}

/**
 * The store took these entries from storage, so a later save may delete
 * them. Not done by `loadPayments` itself: a read the store throws away (a
 * change was made here meanwhile) must not let that change delete what
 * another tab added.
 */
export function adoptPayments(db: QrPlatbyDb, data: PaymentData | null): void {
  known.set(db, new Set(data?.history.map((entry) => entry.id)));
}

export async function loadPayments(
  db: QrPlatbyDb
): Promise<PaymentData | null> {
  const rows = await db.payments.toArray();
  if (rows.length === 0) {
    return null;
  }
  const history = rows
    .sort((a, b) => a.position - b.position)
    .map(({ position: _position, ...record }) => record);
  return { history };
}
