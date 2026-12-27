import { latestIssued } from "@/features/invoice/invoice";
import type { IssuedNumber, Supplier } from "@/features/invoice/types";
import type { QrPlatbyDb } from "./db";
import { canonicalJson } from "./row-merge";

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

async function readSupplier(db: QrPlatbyDb): Promise<Supplier | null> {
  const row = await db.profiles.get("supplier");
  if (!row) {
    return null;
  }
  const { id: _id, ...supplier } = row;
  return supplier;
}

/** The supplier as this page last read or wrote it (canonicalJson); absent until then. */
const known = new WeakMap<QrPlatbyDb, string>();

/** The store took this profile from storage, so a later save compares with it. */
export function adoptProfile(db: QrPlatbyDb, data: ProfileData | null): void {
  known.set(db, canonicalJson(data?.supplier ?? null));
}

/**
 * Saves the supplier if it changed here; otherwise another tab's newer one
 * stays, and the result is true so the page reads it. The last issued number only moves forward:
 * when another tab stored a later one, that stays, and the result is true so
 * the page reads the profile again.
 */
export async function saveProfile(
  db: QrPlatbyDb,
  { lastIssued, supplier }: ProfileData
): Promise<boolean> {
  const mine = canonicalJson(supplier);
  const seen = known.get(db);
  const stale = await db.transaction("rw", db.profiles, db.meta, async () => {
    const theirs = canonicalJson(await readSupplier(db));
    const keepTheirs = mine === seen && theirs !== mine;
    if (keepTheirs) {
      // Not touched here since this page read it.
    } else if (supplier) {
      await db.profiles.put({ ...supplier, id: "supplier" });
    } else {
      await db.profiles.delete("supplier");
    }
    const [storedRow] = await db.meta.bulkGet([LAST_ISSUED_KEY]);
    const stored = parseIssued(storedRow?.value);
    const latest = latestIssued(
      [lastIssued, stored].filter((entry): entry is IssuedNumber =>
        Boolean(entry)
      )
    );
    if (latest) {
      await db.meta.put({
        key: LAST_ISSUED_KEY,
        value: JSON.stringify(latest),
      });
    }
    // latestIssued keeps the first of equals, so this is true only when the
    // stored number is later.
    return keepTheirs || (latest !== undefined && latest !== lastIssued);
  });
  known.set(db, mine);
  return stale;
}

export async function loadProfile(db: QrPlatbyDb): Promise<ProfileData | null> {
  const [supplier, issued] = await Promise.all([
    readSupplier(db),
    db.meta.get(LAST_ISSUED_KEY),
  ]);
  if (!(supplier || issued)) {
    return null;
  }
  return { lastIssued: parseIssued(issued?.value), supplier };
}
