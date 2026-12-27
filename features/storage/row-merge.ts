import type { EntityTable, IDType } from "dexie";

interface Row {
  id: string;
  position: number;
}

/** A value as JSON with keys sorted: one read back from IndexedDB may have its keys in another order. */
export function canonicalJson(data: unknown): string {
  return JSON.stringify(data, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
        )
      : value
  );
}

/**
 * A row's content as text, without its position, so the same row read back
 * or saved by another tab compares equal.
 */
export function rowKey(row: object): string {
  const { position: _position, ...content } = row as Partial<Row>;
  return canonicalJson(content);
}

/** Each row's content as this page last read or wrote it, by id. */
export type SeenRows = Map<string, string>;

export function seenRows(rows: readonly { id: string }[]): SeenRows {
  return new Map(rows.map((row) => [row.id, rowKey(row)]));
}

/**
 * Writes this page's rows over what another tab may have saved since this
 * page read them (`seen`). Only what changed here is written: a row left
 * as it was here keeps another tab's newer copy (in this page's order) or
 * stays deleted, and a row deleted here is deleted unless another tab
 * changed it meanwhile. Call inside a
 * transaction over `table`.
 *
 * `stale` says storage now differs from this page (another tab changed,
 * deleted or added a row), so the page should read it again; `written` is
 * what each of this page's rows is based on afterwards.
 */
export async function mergeRows<T extends Row>(
  table: EntityTable<T, "id">,
  rows: readonly T[],
  seen: SeenRows
): Promise<{ stale: boolean; written: SeenRows }> {
  const stored = new Map((await table.toArray()).map((row) => [row.id, row]));
  const local = new Set(rows.map((row) => row.id));
  const written: SeenRows = new Map();
  const puts: T[] = [];
  let stale = [...stored.keys()].some((id) => !(seen.has(id) || local.has(id)));
  for (const row of rows) {
    const mine = rowKey(row);
    const before = seen.get(row.id);
    const theirs = stored.get(row.id);
    const theirsKey = theirs && rowKey(theirs);
    if (before !== mine || theirsKey === before) {
      puts.push(row);
      written.set(row.id, mine);
    } else {
      // Another tab changed or deleted this row and this page did not touch
      // it. Its copy stays based on what it saw, so a second save before the
      // reload still keeps the other tab's change.
      stale = true;
      written.set(row.id, mine);
      if (theirs) {
        puts.push({ ...theirs, position: row.position });
      }
    }
  }
  // A row removed here that another tab changed since (a pin) stays.
  const deleted = [...seen.keys()].filter((id) => {
    if (local.has(id)) {
      return false;
    }
    const theirs = stored.get(id);
    if (theirs && rowKey(theirs) !== seen.get(id)) {
      stale = true;
      return false;
    }
    return true;
  });
  await table.bulkDelete(deleted as IDType<T, "id">[]);
  await table.bulkPut(puts);
  return { stale, written };
}
