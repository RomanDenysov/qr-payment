import type {
  CustomizerConfig,
  CustomizerTemplate,
} from "@/features/customizer/types";
import type { QrPlatbyDb, StoredAsset, StoredConfig, StoredDesign } from "./db";
import { sha256Hex } from "./hash";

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

/**
 * Template ids this page has read or written. A save deletes only templates
 * this page knew and no longer holds, so one another tab saved meanwhile
 * survives, as payment-storage does for history.
 */
const known = new WeakMap<QrPlatbyDb, Set<string>>();

/** The store took these templates from storage, so a later save may delete them. */
export function adoptDesigns(db: QrPlatbyDb, data: DesignData | null): void {
  known.set(db, new Set(data?.templates.map((template) => template.id)));
}

/**
 * Call inside a transaction over `designs` and `assets`. Logos no design
 * uses any more are dropped. Returns true when another tab deleted a
 * template this page still shows: it is not written back, and the page
 * should read designs again.
 */
export async function writeDesignRows(
  db: QrPlatbyDb,
  rows: DesignRows
): Promise<boolean> {
  const seen = known.get(db) ?? new Set<string>();
  const present = new Set(
    await db.designs.where("kind").equals("template").primaryKeys()
  );
  const kept = rows.designs.filter(
    (row) =>
      row.kind === "current" || !(seen.has(row.id) && !present.has(row.id))
  );
  const templates = new Set(
    kept.filter((row) => row.kind === "template").map((row) => row.id)
  );
  await db.designs.bulkDelete([...seen].filter((id) => !templates.has(id)));
  await db.designs.bulkPut(kept);
  await db.assets.bulkPut(rows.assets);
  const used = new Set(
    (await db.designs.toArray()).map((row) => row.config.logoAssetId)
  );
  const assetIds = await db.assets.toCollection().primaryKeys();
  await db.assets.bulkDelete(assetIds.filter((id) => !used.has(id)));
  known.set(db, templates);
  return kept.length < rows.designs.length;
}

export async function saveDesigns(
  db: QrPlatbyDb,
  data: DesignData
): Promise<boolean> {
  const rows = await toDesignRows(data);
  return db.transaction("rw", db.designs, db.assets, () =>
    writeDesignRows(db, rows)
  );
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
  return { config: fromStoredConfig(current.config, assets), templates };
}
