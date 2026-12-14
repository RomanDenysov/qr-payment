import type { EntityTable, IDType } from "dexie";

interface Row {
  id: string;
  position: number;
}

/**
 * A row's content as text with keys sorted, without its position, so the
 * same row read back or saved by another tab compares equal.
 */
export function rowKey(row: object): string {
  const { position: _position, ...content } = row as Partial<Row>;
  return JSON.stringify(content, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
        )
      : value
  );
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
 * stays deleted, and a row deleted here is deleted. Call inside a
 * transaction over `table`.
 *
 * `stale` says storage now differs from this page (another tab changed,
 * deleted or added a row), so the page should read it again; `written` is
 * what storage holds for this page's rows afterwards.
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
    } else if (theirs && theirsKey) {
      stale = true;
      puts.push({ ...theirs, position: row.position });
      written.set(row.id, theirsKey);
    } else {
      stale = true;
    }
  }
  const deleted = [...seen.keys()].filter((id) => !local.has(id));
  await table.bulkDelete(deleted as IDType<T, "id">[]);
  await table.bulkPut(puts);
  return { stale, written };
}
