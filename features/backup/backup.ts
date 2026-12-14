import { z } from "zod";
import { isValidHex } from "@/features/customizer/contrast";
import { MAX_TEMPLATES, migrateConfig } from "@/features/customizer/store";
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
import { getPaymentFingerprint, trimHistory } from "@/features/payment/store";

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

const text = (max = 500) => z.string().max(max);
const optionalText = (max = 500) => text(max).optional();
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

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  designs: z.object({
    config: configSchema,
    templates: z
      .array(z.object({ config: configSchema, id: text(100), name: text() }))
      .max(MAX_TEMPLATES),
  }),
  exportedAt: z.iso.datetime(),
  history: z.array(recordSchema).max(10_000),
  invoiceProfile: z.object({
    lastIssued: z.object({ issueDate: text(), number: text() }).nullable(),
    supplier: supplierSchema.nullable(),
  }),
  version: z.literal(BACKUP_VERSION),
});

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

/** Reads a backup file's text. Throws NotABackupError for anything else. */
export function parseBackup(source: string): Backup {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch (error) {
    throw new NotABackupError("Not JSON", { cause: error });
  }
  const result = backupSchema.safeParse(json);
  if (!result.success) {
    throw new NotABackupError("Not a QR Platby backup", {
      cause: result.error,
    });
  }
  return result.data as Backup;
}

export interface BackupState {
  designs: Backup["designs"];
  history: PaymentRecord[];
  invoiceProfile: Backup["invoiceProfile"];
}

export interface RestoreCounts {
  designs: number;
  invoices: number;
  payments: number;
}

const sameCustomer = (a: Invoice, b: Invoice) =>
  a.customer.name.trim() === b.customer.name.trim() &&
  a.customer.ico.trim() === b.customer.ico.trim();

/**
 * Adds a backup's history to the one here. A payment already here stays as
 * it is (a pin from the backup carries over). An invoice already here under
 * its number is the same invoice when the customer matches, and the later of
 * the two is kept; for another customer both are kept, because both were
 * issued and the user has to see the clash.
 */
function mergeHistory(
  current: PaymentRecord[],
  incoming: PaymentRecord[],
  counts: RestoreCounts
): PaymentRecord[] {
  const merged = [...current];
  const ids = new Set(merged.map((entry) => entry.id));
  const add = (entry: PaymentRecord) => {
    const id = ids.has(entry.id) ? crypto.randomUUID() : entry.id;
    ids.add(id);
    merged.push({ ...entry, id });
  };
  for (const entry of incoming) {
    const { invoice } = entry;
    const index = invoice
      ? merged.findIndex(
          (kept) =>
            kept.invoice?.number.trim() === invoice.number.trim() &&
            sameCustomer(kept.invoice, invoice)
        )
      : merged.findIndex(
          (kept) =>
            !kept.invoice &&
            getPaymentFingerprint(kept) === getPaymentFingerprint(entry)
        );
    const here = merged[index];
    if (!here) {
      add(entry);
      if (invoice) {
        counts.invoices += 1;
      } else {
        counts.payments += 1;
      }
      continue;
    }
    const name = here.name ?? entry.name;
    merged[index] =
      invoice && entry.createdAt > here.createdAt
        ? { ...entry, id: here.id, ...(name && { name }) }
        : { ...here, ...(name && { name }) };
  }
  // createdAt is an ISO string, so it sorts as text.
  merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return trimHistory(merged);
}

/** JSON with keys sorted: a design read back from IndexedDB has its keys in another order. */
const canonical = (value: unknown) =>
  JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => a.localeCompare(b))
        )
      : inner
  );

const isDefaultDesign = (config: CustomizerConfig) =>
  canonical(config) === canonical(DEFAULT_CUSTOMIZER_CONFIG);

/** The backup's design replaces only the default one; its templates join those here. */
function mergeDesigns(
  current: Backup["designs"],
  incoming: Backup["designs"],
  counts: RestoreCounts
): Backup["designs"] {
  const ids = new Set(current.templates.map((template) => template.id));
  const added = incoming.templates
    .filter((template) => !ids.has(template.id))
    .map((template) => structuredClone(template));
  for (const template of added) {
    migrateConfig(template.config);
  }
  const templates = [...current.templates, ...added].slice(0, MAX_TEMPLATES);
  counts.designs = templates.length - current.templates.length;
  if (!isDefaultDesign(current.config)) {
    return { config: current.config, templates };
  }
  const config = structuredClone(incoming.config);
  migrateConfig(config);
  return { config, templates };
}

/** Merges a backup into what this browser holds; nothing here is deleted or overwritten by older data. */
export function mergeBackup(
  current: BackupState,
  backup: Backup
): { counts: RestoreCounts; state: BackupState } {
  const counts: RestoreCounts = { designs: 0, invoices: 0, payments: 0 };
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
  return {
    counts,
    state: {
      designs,
      history,
      invoiceProfile: { lastIssued: latestIssued(issued) ?? null, supplier },
    },
  };
}
