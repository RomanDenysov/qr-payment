import type { IssuedNumber, Supplier } from "@/features/invoice/types";
import type { QrPlatbyDb } from "./db";

export interface ProfileData {
  lastIssued: IssuedNumber | null;
  supplier: Supplier | null;
}

const LAST_ISSUED_KEY = "lastIssuedInvoice";

function parseIssued(value: string | undefined): IssuedNumber | null {
  if (!value) {
    return null;
  }
  try {
    const parsed = JSON.parse(value) as Partial<IssuedNumber>;
    return typeof parsed.number === "string" &&
      typeof parsed.issueDate === "string"
      ? { issueDate: parsed.issueDate, number: parsed.number }
      : null;
  } catch {
    return null;
  }
}

export async function saveProfile(
  db: QrPlatbyDb,
  { lastIssued, supplier }: ProfileData
): Promise<void> {
  await db.transaction("rw", db.profiles, db.meta, async () => {
    if (supplier) {
      await db.profiles.put({ ...supplier, id: "supplier" });
    } else {
      await db.profiles.delete("supplier");
    }
    if (lastIssued) {
      await db.meta.put({
        key: LAST_ISSUED_KEY,
        value: JSON.stringify(lastIssued),
      });
    } else {
      await db.meta.delete(LAST_ISSUED_KEY);
    }
  });
}

export async function loadProfile(db: QrPlatbyDb): Promise<ProfileData | null> {
  const [row, issued] = await Promise.all([
    db.profiles.get("supplier"),
    db.meta.get(LAST_ISSUED_KEY),
  ]);
  if (!(row || issued)) {
    return null;
  }
  let supplier: Supplier | null = null;
  if (row) {
    const { id: _id, ...rest } = row;
    supplier = rest;
  }
  return { lastIssued: parseIssued(issued?.value), supplier };
}
