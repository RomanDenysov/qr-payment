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

/** Call inside a transaction over `designs` and `assets`. Logos no design uses any more are dropped. */
export async function writeDesignRows(
  db: QrPlatbyDb,
  rows: DesignRows
): Promise<void> {
  await db.designs.clear();
  await db.designs.bulkPut(rows.designs);
  await db.assets.clear();
  await db.assets.bulkPut(rows.assets);
}

export async function saveDesigns(
  db: QrPlatbyDb,
  data: DesignData
): Promise<void> {
  const rows = await toDesignRows(data);
  await db.transaction("rw", db.designs, db.assets, () =>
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
