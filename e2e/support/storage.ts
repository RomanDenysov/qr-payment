import type { Page } from "@playwright/test";

/**
 * The rows of one IndexedDB table. The app writes a few milliseconds after a
 * change; a test that reloads or leaves the page polls this first, since no
 * person is that fast.
 */
export function storedRows(
  page: Page,
  table: "drafts" | "payments"
): Promise<Record<string, unknown>[]> {
  return page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("qr-platby");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const rows = db.transaction(name).objectStore(name).getAll();
          rows.onerror = () => reject(rows.error);
          rows.onsuccess = () => {
            db.close();
            resolve(rows.result);
          };
        };
      }),
    table
  );
}
