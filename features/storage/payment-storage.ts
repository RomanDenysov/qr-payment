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

/** Call inside a transaction over `payments`. */
export async function writePaymentRows(
  db: QrPlatbyDb,
  rows: StoredPayment[]
): Promise<void> {
  await db.payments.clear();
  await db.payments.bulkPut(rows);
}

export async function savePayments(
  db: QrPlatbyDb,
  data: PaymentData
): Promise<void> {
  const rows = toPaymentRows(data);
  await db.transaction("rw", db.payments, () => writePaymentRows(db, rows));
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
