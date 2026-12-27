import { z } from "zod";
import { isValidHex } from "@/features/customizer/contrast";
import {
  canonicalConfig,
  MAX_TEMPLATES,
  migrateConfig,
  sameConfig,
} from "@/features/customizer/store";
import type {
  CustomizerConfig,
  CustomizerTemplate,
} from "@/features/customizer/types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { latestIssued } from "@/features/invoice/invoice";
import { normalizeSupplier } from "@/features/invoice/profile-store";
import type { Invoice, IssuedNumber, Supplier } from "@/features/invoice/types";
import type { PaymentFormData, PaymentRecord } from "@/features/payment/schema";
import { PERIODICITIES } from "@/features/payment/standing-order";
import {
  getPaymentFingerprint,
  isKept,
  MAX_HISTORY_SIZE,
  trimHistory,
} from "@/features/payment/store";

/**
 * A backup file: everything this browser keeps that the user would miss on
 * a new device or after the browser clears its storage. The QR images are
 * not in it; they are drawn again from the payments and designs.
 */
export interface Backup {
  app: typeof BACKUP_APP;
  designs: { config: CustomizerConfig; templates: CustomizerTemplate[] };
  exportedAt: string;
  history: PaymentRecord[];
  invoiceProfile: {
    lastIssued: IssuedNumber | null;
    supplier: Supplier | null;
  };
  version: typeof BACKUP_VERSION;
}

export const BACKUP_APP = "qr-platby.com";
export const BACKUP_VERSION = 1;

/** Sent by other apps' JSON or a damaged file; the UI says the file is not a backup. */
export class NotABackupError extends Error {
  override name = "NotABackupError";
}

// Generous: a longer value than any input takes only skips its entry.
const text = (max = 10_000) => z.string().max(max);
const optionalText = (max = 10_000) => text(max).optional();
const color = z.string().refine(isValidHex);

const paymentFields = {
  amount: z.number().finite().min(0),
  bic: optionalText(),
  constantSymbol: optionalText(),
  currency: z.enum(["EUR", "CZK"]).optional(),
  format: z.enum(["bysquare", "epc", "spayd"]),
  iban: text(64),
  instantPayment: z.boolean().optional(),
  invoiceId: optionalText(),
  paymentDueDate: optionalText(),
  paymentNote: optionalText(),
  periodicity: z.union([z.enum(PERIODICITIES), z.literal("")]).optional(),
  purposeCode: optionalText(),
  recipientName: optionalText(),
  specificSymbol: optionalText(),
  spaydReference: optionalText(),
  standingOrderDay: optionalText(),
  standingOrderLastDate: optionalText(),
  variableSymbol: optionalText(),
  // A payment field added to the form without a line here fails to compile.
} satisfies Record<keyof PaymentFormData, z.ZodType>;

const party = {
  city: text(),
  country: text(2),
  dic: text(),
  ico: text(),
  name: text(),
  street: text(),
  vatId: text(),
};

const supplierSchema = z.object({
  ...party,
  bic: text(),
  country: z.enum(["SK", "CZ"]),
  iban: text(64),
  register: text(),
  vatPayer: z.boolean().nullable(),
}) satisfies z.ZodType<Supplier>;

const invoiceSchema = z.object({
  bilingual: z.boolean(),
  currency: z.enum(["EUR", "CZK"]),
  customer: z.object({ ...party, kind: z.enum(["business", "person"]) }),
  deliveryDate: text(),
  dueDays: z.number().int().min(0).max(3650),
  issueDate: text(),
  items: z
    .array(
      z.object({
        description: text(),
        id: text(),
        quantity: z.number().finite(),
        unit: text(),
        unitPrice: z.number().finite(),
      })
    )
    .max(500),
  number: text(),
  supplier: supplierSchema,
  vsOverride: text(),
}) satisfies z.ZodType<Invoice>;

const recordSchema = z.object({
  ...paymentFields,
  createdAt: z.iso.datetime(),
  id: text(100).min(1),
  invoice: invoiceSchema.optional(),
  name: optionalText(),
});

const fillSchema = z.discriminatedUnion("kind", [
  z.object({ color, kind: z.literal("solid") }),
  z.object({
    from: color,
    kind: z.enum(["linear", "radial"]),
    rotation: z.number().finite(),
    to: color,
  }),
]);

const position = z.enum([
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
]);

const configSchema = z.object({
  bgFill: fillSchema,
  centerText: text(),
  centerTextBold: z.boolean(),
  centerTextEnabled: z.boolean(),
  centerTextFont: z.enum(["mono", "sans", "serif"]),
  centerTextPosition: position,
  centerTextSize: z.enum(["small", "medium", "large"]),
  dotStyle: z.enum(["square", "rounded", "dots", "classy-rounded"]),
  downloadSize: z.enum(["small", "standard", "document", "print"]),
  fgFill: fillSchema,
  frame: z.object({
    borderColor: color,
    borderWidth: z.number().finite().min(0).max(100),
    caption: text(),
    captionBold: z.boolean(),
    captionSize: z.number().finite().min(1).max(200),
    enabled: z.boolean(),
    font: z.enum(["sans", "serif", "mono"]),
    textColor: color,
    title: text(),
    titleBold: z.boolean(),
    titleSize: z.number().finite().min(1).max(200),
  }),
  // A logo as the uploader keeps it: an image data URL or SVG text. Anything
  // else (a remote URL) would be fetched every time the QR is drawn.
  logo: z
    .string()
    .max(500_000)
    .refine(
      (logo) =>
        logo.startsWith("data:image/") || logo.trimStart().startsWith("<")
    )
    .nullable(),
  logoPosition: position,
  logoSizePct: z.number().finite().min(0).max(100),
}) satisfies z.ZodType<CustomizerConfig>;

/**
 * The file's frame. Entries are checked one by one below, so one entry the
 * schema refuses (a field longer than any input allows, a row an older
 * release saved incompletely) skips that entry instead of the whole file.
 */
const frameSchema = z.object({
  app: z.literal(BACKUP_APP),
  designs: z.object({
    config: z.unknown(),
    templates: z.array(z.unknown()).max(1000),
  }),
  history: z.array(z.unknown()).max(10_000),
  invoiceProfile: z.object({
    lastIssued: z.unknown(),
    supplier: z.unknown(),
  }),
  version: z.literal(BACKUP_VERSION),
});

const templateSchema = z.object({
  config: configSchema,
  id: text(100),
  name: text(),
});

const issuedSchema = z.object({ issueDate: z.iso.date(), number: text() });

/** Larger than any real backup: thousands of invoices and 30 designs with logos. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export function createBackup(
  data: Pick<Backup, "designs" | "history" | "invoiceProfile">,
  now: Date
): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    history: data.history.map(({ qrDataUrl: _qr, ...record }) => record),
    designs: data.designs,
    invoiceProfile: data.invoiceProfile,
  };
}

/** A backup as read: entries that failed their check are left out and counted. */
export interface ParsedBackup {
  designs: {
    /** Null when the file's design failed its check: the one here stays. */
    config: CustomizerConfig | null;
    templates: CustomizerTemplate[];
  };
  history: PaymentRecord[];
  invoiceProfile: Backup["invoiceProfile"];
  /** Entries and templates left out because they failed their check. */
  skipped: number;
}

function valid<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

/** Reads a backup file's text. Throws NotABackupError for anything else. */
export function parseBackup(source: string): ParsedBackup {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch (error) {
    throw new NotABackupError("Not JSON", { cause: error });
  }
  const frame = frameSchema.safeParse(json);
  if (!frame.success) {
    throw new NotABackupError("Not a QR Platby backup", {
      cause: frame.error,
    });
  }
  const { designs, history, invoiceProfile } = frame.data;
  const records = history.map((entry) => valid(recordSchema, entry));
  const templates = designs.templates.map((entry) =>
    valid(templateSchema, entry)
  );
  const kept = <T>(entries: (T | null)[]) =>
    entries.filter((entry): entry is T => entry !== null);
  return {
    designs: {
      config: valid(configSchema, designs.config),
      templates: kept(templates),
    },
    history: kept(records),
    invoiceProfile: {
      lastIssued: valid(issuedSchema, invoiceProfile.lastIssued),
      supplier: valid(supplierSchema, invoiceProfile.supplier),
    },
    skipped:
      records.length -
      kept(records).length +
      templates.length -
      kept(templates).length,
  };
}

/** The file had entries, and none of them could be read. */
export function hasNothingValid(backup: ParsedBackup): boolean {
  return (
    backup.skipped > 0 &&
    backup.history.length === 0 &&
    backup.designs.templates.length === 0 &&
    backup.designs.config === null &&
    backup.invoiceProfile.supplier === null &&
    backup.invoiceProfile.lastIssued === null
  );
}

export interface BackupState {
  designs: Backup["designs"];
  history: PaymentRecord[];
  invoiceProfile: Backup["invoiceProfile"];
}

export interface RestoreCounts {
  designs: number;
  /** New templates the template limit left out. */
  designsOverLimit: number;
  invoices: number;
  /** Plain payments older than the history limit allows next to the ones here. */
  overLimit: number;
  payments: number;
  /** Entries here that took a pin or a later invoice copy, and settings taken from the file: the design in use, the supplier, the invoice numbering. */
  settings: number;
  skipped: number;
}

/** An issued invoice is the same one when its number and customer match. */
const invoiceKey = ({ customer, number }: Invoice) =>
  [number.trim(), customer.name.trim(), customer.ico.trim()].join("\u0000");

const entryKey = (entry: PaymentRecord) =>
  entry.invoice ? invoiceKey(entry.invoice) : getPaymentFingerprint(entry);

/** The same entry here and in the file: a pin from either stays, and an invoice keeps its later copy. */
function combine(kept: PaymentRecord, entry: PaymentRecord): PaymentRecord {
  const name = kept.name ?? entry.name;
  const base =
    entry.invoice && entry.createdAt > kept.createdAt
      ? { ...entry, id: kept.id }
      : kept;
  return name && base.name !== name ? { ...base, name } : base;
}

/**
 * Adds a backup's history to the one here; nothing here is removed. A
 * payment already here stays as it is (a pin from the backup carries over).
 * An invoice already here under its number and customer keeps the later
 * copy; under the same number for another customer both stay, because both
 * were issued and the user has to see the clash. New plain payments fill
 * only the room the history limit leaves, newest first.
 */
function mergeHistory(
  current: PaymentRecord[],
  incoming: PaymentRecord[],
  counts: RestoreCounts
): PaymentRecord[] {
  const merged = [...current];
  const ids = new Set(merged.map((entry) => entry.id));
  const byKey = new Map(merged.map((entry, index) => [entryKey(entry), index]));
  // Equal dates keep the order of history here, then of the file.
  const rank = new Map(merged.map((entry, index) => [entry.id, index]));
  const fileOrder = new Map(incoming.map((entry, index) => [entry, index]));
  const order = (entry: PaymentRecord) =>
    rank.get(entry.id) ?? current.length + (fileOrder.get(entry) ?? 0);
  // createdAt is an ISO string, so it sorts as text.
  const newestFirst = (a: PaymentRecord, b: PaymentRecord) =>
    b.createdAt.localeCompare(a.createdAt) || order(a) - order(b);
  const add = (entry: PaymentRecord) => {
    const id = ids.has(entry.id) ? crypto.randomUUID() : entry.id;
    ids.add(id);
    rank.set(id, order(entry));
    merged.push({ ...entry, id });
    byKey.set(entryKey(entry), merged.length - 1);
  };

  const candidates = new Map<string, PaymentRecord>();
  for (const entry of incoming) {
    const key = entryKey(entry);
    const index = byKey.get(key);
    const kept = index === undefined ? undefined : merged[index];
    if (index !== undefined && kept) {
      merged[index] = combine(kept, entry);
      counts.settings += merged[index] === kept ? 0 : 1;
    } else if (entry.invoice) {
      add(entry);
      counts.invoices += 1;
    } else if (!candidates.has(key)) {
      candidates.set(key, entry);
    }
  }

  let room = Math.max(
    0,
    MAX_HISTORY_SIZE - current.filter((entry) => !isKept(entry)).length
  );
  for (const entry of [...candidates.values()].sort(newestFirst)) {
    const pinned = isKept(entry);
    if (!(pinned || room > 0)) {
      counts.overLimit += 1;
      continue;
    }
    room -= pinned ? 0 : 1;
    add(entry);
    counts.payments += 1;
  }
  return trimHistory(merged.sort(newestFirst));
}

/**
 * The backup's design replaces only the default one. Its templates join
 * those here with new ids (an id from a file must never meet a row here,
 * "current" included); one with the same name and look as a template here
 * is the same template.
 */
function mergeDesigns(
  current: Backup["designs"],
  incoming: ParsedBackup["designs"],
  counts: RestoreCounts
): Backup["designs"] {
  const keyOf = (template: CustomizerTemplate) =>
    `${template.name}\u0000${canonicalConfig(template.config)}`;
  const seen = new Set(current.templates.map(keyOf));
  const added: CustomizerTemplate[] = [];
  for (const template of incoming.templates) {
    const config = structuredClone(template.config);
    migrateConfig(config);
    const copy = { config, id: crypto.randomUUID(), name: template.name };
    if (!seen.has(keyOf(copy))) {
      seen.add(keyOf(copy));
      added.push(copy);
    }
  }
  const room = Math.max(0, MAX_TEMPLATES - current.templates.length);
  const templates = [...current.templates, ...added.slice(0, room)];
  counts.designs = templates.length - current.templates.length;
  counts.designsOverLimit = added.length - counts.designs;
  if (
    !(incoming.config && sameConfig(current.config, DEFAULT_CUSTOMIZER_CONFIG))
  ) {
    return { config: current.config, templates };
  }
  const config = structuredClone(incoming.config);
  migrateConfig(config);
  return {
    config: sameConfig(config, current.config) ? current.config : config,
    templates,
  };
}

/** Merges a backup into what this browser holds; nothing here is deleted or overwritten by older data. */
export function mergeBackup(
  current: BackupState,
  backup: ParsedBackup
): { counts: RestoreCounts; state: BackupState } {
  const counts: RestoreCounts = {
    designs: 0,
    designsOverLimit: 0,
    invoices: 0,
    overLimit: 0,
    payments: 0,
    settings: 0,
    skipped: backup.skipped,
  };
  const history = mergeHistory(current.history, backup.history, counts);
  const designs = mergeDesigns(current.designs, backup.designs, counts);
  const issued = [
    current.invoiceProfile.lastIssued,
    backup.invoiceProfile.lastIssued,
  ].filter((entry): entry is IssuedNumber => Boolean(entry));
  const supplier =
    current.invoiceProfile.supplier ??
    (backup.invoiceProfile.supplier
      ? normalizeSupplier(backup.invoiceProfile.supplier)
      : null);
  const lastIssued = latestIssued(issued) ?? null;
  counts.settings += [
    designs.config !== current.designs.config,
    supplier !== current.invoiceProfile.supplier,
    lastIssued !== current.invoiceProfile.lastIssued,
  ].filter(Boolean).length;
  return {
    counts,
    state: { designs, history, invoiceProfile: { lastIssued, supplier } },
  };
}
