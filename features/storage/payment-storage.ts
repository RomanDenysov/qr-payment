import type { PaymentRecord } from "@/features/payment/schema";
import type { QrPlatbyDb, StoredPayment } from "./db";
import type { SeenRows } from "./row-merge";
import { mergeRows, seenRows } from "./row-merge";

export interface PaymentData {
  /** How many times this page cleared history; see writePaymentRows. */
  clears?: number;
  history: PaymentRecord[];
}

/** An entry as it is stored: the QR image never is. */
export function withoutQr({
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
 * History as this page last read or wrote it. A save writes only what
 * changed here, so another tab's new entry, pin or deletion survives this
 * tab's next save (see mergeRows).
 */
const known = new WeakMap<QrPlatbyDb, SeenRows>();
const clearsDone = new WeakMap<QrPlatbyDb, number>();

/**
 * Call inside a transaction over `payments`. `stale` says storage differs
 * from `rows` afterwards (another tab's change won), so the page should read
 * history again; `written` is what the page has seen once the transaction is
 * committed, and not before: a full disk can still undo all of it. A new Clear history (`clears` went up) first
 * deletes every row, also ones this page never saw, so no IBAN is left
 * behind; an empty history otherwise deletes only what was removed here.
 */
export async function writePaymentRows(
  db: QrPlatbyDb,
  rows: StoredPayment[],
  clears = 0
): Promise<{ stale: boolean; written: SeenRows }> {
  const clearFirst = clears > (clearsDone.get(db) ?? 0);
  if (clearFirst) {
    await db.payments.clear();
  }
  const seen = clearFirst ? undefined : known.get(db);
  return mergeRows(db.payments, rows, seen ?? new Map());
}

export async function savePayments(
  db: QrPlatbyDb,
  data: PaymentData
): Promise<boolean> {
  const rows = toPaymentRows(data);
  const { stale, written } = await db.transaction("rw", db.payments, () =>
    writePaymentRows(db, rows, data.clears)
  );
  known.set(db, written);
  clearsDone.set(db, Math.max(data.clears ?? 0, clearsDone.get(db) ?? 0));
  return stale;
}

/**
 * The store took these entries from storage, so a later save compares with
 * them. Not done by `loadPayments` itself: a read the store throws away (a
 * change was made here meanwhile) must not count as seen.
 */
export function adoptPayments(db: QrPlatbyDb, data: PaymentData | null): void {
  known.set(db, seenRows(data?.history.map(withoutQr) ?? []));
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
