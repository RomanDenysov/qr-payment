import type {
  CustomizerConfig,
  CustomizerTemplate,
} from "@/features/customizer/types";
import type { QrPlatbyDb, StoredAsset, StoredConfig, StoredDesign } from "./db";
import { sha256Hex } from "./hash";
import type { SeenRows } from "./row-merge";
import { mergeRows, seenRows } from "./row-merge";

export interface DesignData {
  config: CustomizerConfig;
  templates: CustomizerTemplate[];
}

interface DesignRows {
  assets: StoredAsset[];
  designs: StoredDesign[];
}

async function toStoredConfig(
  config: CustomizerConfig,
  assets: Map<string, string>
): Promise<StoredConfig> {
  const { logo, ...rest } = config;
  if (!logo) {
    return { ...rest, logoAssetId: null };
  }
  const id = await sha256Hex(logo);
  assets.set(id, logo);
  return { ...rest, logoAssetId: id };
}

function fromStoredConfig(
  stored: StoredConfig,
  assets: Map<string, string>
): CustomizerConfig {
  const { logoAssetId, ...rest } = stored;
  return {
    ...rest,
    logo: logoAssetId ? (assets.get(logoAssetId) ?? null) : null,
  };
}

/** Async because logos are hashed, so do it before opening a transaction. */
export async function toDesignRows({
  config,
  templates,
}: DesignData): Promise<DesignRows> {
  const assets = new Map<string, string>();
  const current: StoredDesign = {
    config: await toStoredConfig(config, assets),
    id: "current",
    kind: "current",
    position: 0,
  };
  const saved = await Promise.all(
    templates.map(
      async (template, position): Promise<StoredDesign> => ({
        config: await toStoredConfig(template.config, assets),
        id: template.id,
        kind: "template",
        name: template.name,
        position,
      })
    )
  );
  return {
    assets: Array.from(assets, ([id, data]) => ({ data, id })),
    designs: [current, ...saved],
  };
}

/** Design rows as this page last read or wrote them; see mergeRows. */
const known = new WeakMap<QrPlatbyDb, SeenRows>();
/** The rows each `loadDesigns` result came from, until the store takes it. */
const readRows = new WeakMap<DesignData, SeenRows>();

/** The store took these designs from storage, so a later save compares with them. */
export function adoptDesigns(db: QrPlatbyDb, data: DesignData | null): void {
  known.set(db, (data && readRows.get(data)) ?? new Map());
}

/**
 * Call inside a transaction over `designs` and `assets`. Writes only the
 * designs changed here (another tab's newer template or current design
 * stays), then drops logos no stored design uses. The result is mergeRows':
 * `written` counts as seen only once the transaction is committed.
 */
export async function writeDesignRows(
  db: QrPlatbyDb,
  rows: DesignRows
): Promise<{ stale: boolean; written: SeenRows }> {
  const merged = await mergeRows(
    db.designs,
    rows.designs,
    known.get(db) ?? new Map()
  );
  await db.assets.bulkPut(rows.assets);
  const used = new Set(
    (await db.designs.toArray()).map((row) => row.config.logoAssetId)
  );
  const assetIds = await db.assets.toCollection().primaryKeys();
  await db.assets.bulkDelete(assetIds.filter((id) => !used.has(id)));
  return merged;
}

export async function saveDesigns(
  db: QrPlatbyDb,
  data: DesignData
): Promise<boolean> {
  const rows = await toDesignRows(data);
  const { stale, written } = await db.transaction(
    "rw",
    db.designs,
    db.assets,
    () => writeDesignRows(db, rows)
  );
  known.set(db, written);
  return stale;
}

export async function loadDesigns(db: QrPlatbyDb): Promise<DesignData | null> {
  const [rows, assetRows] = await db.transaction(
    "r",
    db.designs,
    db.assets,
    () => Promise.all([db.designs.toArray(), db.assets.toArray()])
  );
  const current = rows.find((row) => row.kind === "current");
  if (!current) {
    return null;
  }
  const assets = new Map(assetRows.map((asset) => [asset.id, asset.data]));
  const templates = rows
    .filter((row) => row.kind === "template")
    .sort((a, b) => a.position - b.position)
    .map((row) => ({
      config: fromStoredConfig(row.config, assets),
      id: row.id,
      name: row.name ?? "",
    }));
  const data = { config: fromStoredConfig(current.config, assets), templates };
  readRows.set(data, seenRows(rows));
  return data;
}
