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

/**
 * Call inside a transaction over `payments`. Returns true when storage
 * differs from `rows` because another tab deleted entries this page still
 * shows: those are not written back (that would undo the other tab's Clear
 * history), and the page should read history again.
 */
export async function writePaymentRows(
  db: QrPlatbyDb,
  rows: StoredPayment[]
): Promise<boolean> {
  const seen = known.get(db) ?? new Set<string>();
  const present = new Set(await db.payments.toCollection().primaryKeys());
  const deletedElsewhere = (row: StoredPayment) =>
    seen.has(row.id) && !present.has(row.id);
  const kept = rows.filter((row) => !deletedElsewhere(row));
  const ids = new Set(kept.map((row) => row.id));
  await db.payments.bulkDelete([...seen].filter((id) => !ids.has(id)));
  await db.payments.bulkPut(kept);
  known.set(db, ids);
  return kept.length < rows.length;
}

export function savePayments(
  db: QrPlatbyDb,
  data: PaymentData
): Promise<boolean> {
  const rows = toPaymentRows(data);
  return db.transaction("rw", db.payments, () => writePaymentRows(db, rows));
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
