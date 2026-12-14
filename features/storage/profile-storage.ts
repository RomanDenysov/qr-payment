import type { Supplier } from "@/features/invoice/types";
import type { QrPlatbyDb } from "./db";

export async function saveProfile(
  db: QrPlatbyDb,
  supplier: Supplier | null
): Promise<void> {
  if (supplier) {
    await db.profiles.put({ ...supplier, id: "supplier" });
  } else {
    await db.profiles.delete("supplier");
  }
}

export async function loadProfile(db: QrPlatbyDb): Promise<Supplier | null> {
  const row = await db.profiles.get("supplier");
  if (!row) {
    return null;
  }
  const { id: _id, ...supplier } = row;
  return supplier;
}
