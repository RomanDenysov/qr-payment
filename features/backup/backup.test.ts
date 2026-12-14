import { describe, expect, test } from "bun:test";
import type { CustomizerConfig } from "@/features/customizer/types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { emptySupplier, newInvoice } from "@/features/invoice/invoice";
import type { Invoice } from "@/features/invoice/types";
import type { PaymentRecord } from "@/features/payment/schema";
import type { BackupState } from "./backup";
import {
  createBackup,
  mergeBackup,
  NotABackupError,
  parseBackup,
} from "./backup";

const NOW = new Date("2026-12-14T12:00:00.000Z");

function payment(
  id: string,
  extra: Partial<PaymentRecord> = {}
): PaymentRecord {
  return {
    amount: 10,
    createdAt: "2026-12-01T10:00:00.000Z",
    currency: "EUR",
    format: "bysquare",
    iban: `SK31120000001987426375${id.padStart(2, "0")}`,
    id,
    recipientName: "Firma s.r.o.",
    ...extra,
  };
}

function invoice(number: string, customer: string): Invoice {
  const issued = newInvoice({
    lastNumber: undefined,
    supplier: { ...emptySupplier("SK"), name: "Dodávateľ" },
    today: "2026-12-10",
  });
  return {
    ...issued,
    customer: { ...issued.customer, name: customer },
    number,
  };
}

function design(color: string): CustomizerConfig {
  return {
    ...structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
    fgFill: { color, kind: "solid" },
  };
}

const empty: BackupState = {
  designs: {
    config: structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
    templates: [],
  },
  history: [],
  invoiceProfile: { lastIssued: null, supplier: null },
};

/** A backup as the file holds it, read back through the parser. */
function backupOf(state: BackupState) {
  return parseBackup(JSON.stringify(createBackup(state, NOW)));
}

describe("backup file", () => {
  test("reads back what it wrote, without QR images", () => {
    const state: BackupState = {
      designs: {
        config: { ...design("#112233"), logo: "data:image/png;base64,AAAA" },
        templates: [{ config: design("#445566"), id: "t1", name: "Modrý" }],
      },
      history: [
        payment("1", { qrDataUrl: "data:image/png;base64,QR" }),
        payment("2", { invoice: invoice("2026-0001", "Kaviareň") }),
      ],
      invoiceProfile: {
        lastIssued: { issueDate: "2026-12-10", number: "2026-0001" },
        supplier: emptySupplier("SK"),
      },
    };
    const backup = backupOf(state);
    expect(backup.history[0]).not.toHaveProperty("qrDataUrl");
    expect(backup.history[1]?.invoice?.number).toBe("2026-0001");
    expect(backup.designs).toEqual(state.designs);
    expect(backup.skipped).toBe(0);
    expect(backup.invoiceProfile).toEqual(state.invoiceProfile);
  });

  test("refuses other JSON and a broken file", () => {
    expect(() => parseBackup("{}")).toThrow(NotABackupError);
    expect(() => parseBackup("not json")).toThrow(NotABackupError);
    expect(() => parseBackup('{"app":"qr-platby.com","version":2}')).toThrow(
      NotABackupError
    );
  });

  test("leaves out entries that fail their check, including values that could escape into an SVG", () => {
    const file = createBackup(
      {
        ...empty,
        designs: {
          config: design("#112233"),
          templates: [{ config: design("#445566"), id: "t1", name: "Modrý" }],
        },
        history: [payment("1"), payment("2")],
      },
      NOW
    );
    const broken = structuredClone(file) as unknown as {
      designs: { config: { logo: string }; templates: { config: object }[] };
      history: object[];
    };
    broken.designs.config.logo = "https://example.com/pixel.png";
    broken.designs.templates[0] = {
      config: {
        ...design("#000000"),
        fgFill: { color: '#000"/><script>', kind: "solid" },
      },
    };
    broken.history[1] = { ...file.history[1], amount: "lots" };
    const parsed = parseBackup(JSON.stringify(broken));
    expect(parsed.history.map((entry) => entry.id)).toEqual(["1"]);
    expect(parsed.designs.config).toBeNull();
    expect(parsed.designs.templates).toEqual([]);
    expect(parsed.skipped).toBe(2);
  });
});

describe("mergeBackup", () => {
  test("fills an empty browser and counts what it added", () => {
    const backup = backupOf({
      designs: {
        config: design("#112233"),
        templates: [{ config: design("#445566"), id: "t1", name: "Modrý" }],
      },
      history: [
        payment("1"),
        payment("2", { invoice: invoice("2026-0001", "Kaviareň") }),
      ],
      invoiceProfile: {
        lastIssued: { issueDate: "2026-12-10", number: "2026-0001" },
        supplier: emptySupplier("SK"),
      },
    });
    const { counts, state } = mergeBackup(empty, backup);
    expect(counts).toEqual({
      designs: 1,
      designsOverLimit: 0,
      invoices: 1,
      overLimit: 0,
      payments: 1,
      // the design in use, the supplier and the invoice numbering
      settings: 3,
      skipped: 0,
    });
    expect(state.history.map((entry) => entry.id)).toEqual(["1", "2"]);
    expect(state.designs.config.fgFill).toEqual({
      color: "#112233",
      kind: "solid",
    });
    expect(state.invoiceProfile.lastIssued?.number).toBe("2026-0001");
  });

  test("keeps a payment already here and carries over a pin", () => {
    const here = { ...empty, history: [payment("1")] };
    const backup = backupOf({
      ...empty,
      history: [payment("9", { iban: payment("1").iban, name: "Nájom" })],
    });
    const { counts, state } = mergeBackup(here, backup);
    expect(counts.payments).toBe(0);
    expect(counts.settings).toBe(1);
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toMatchObject({ id: "1", name: "Nájom" });
  });

  test("templates over the limit are counted and none here is dropped", () => {
    const templates = Array.from({ length: 30 }, (_, index) => ({
      config: design(`#0000${String(index).padStart(2, "0")}`),
      id: `here-${index}`,
      name: `Tu ${index}`,
    }));
    const here = {
      ...empty,
      designs: { ...empty.designs, templates: [...templates, templates[0]] },
    };
    const backup = backupOf({
      ...empty,
      designs: {
        config: DEFAULT_CUSTOMIZER_CONFIG,
        templates: [{ config: design("#445566"), id: "t1", name: "Modrý" }],
      },
    });
    const { counts, state } = mergeBackup(here, backup);
    expect(counts.designs).toBe(0);
    expect(counts.designsOverLimit).toBe(1);
    expect(state.designs.templates).toHaveLength(31);
  });

  test("restoring the same backup twice adds nothing", () => {
    const backup = backupOf({
      designs: {
        config: design("#112233"),
        templates: [{ config: design("#445566"), id: "t1", name: "Modrý" }],
      },
      history: [
        payment("1", { name: "Nájom" }),
        payment("2", { invoice: invoice("2026-0001", "Kaviareň") }),
      ],
      invoiceProfile: {
        lastIssued: { issueDate: "2026-12-10", number: "2026-0001" },
        supplier: emptySupplier("SK"),
      },
    });
    const once = mergeBackup(empty, backup).state;
    const twice = mergeBackup(once, backup);
    expect(twice.counts).toEqual({
      designs: 0,
      designsOverLimit: 0,
      invoices: 0,
      overLimit: 0,
      payments: 0,
      settings: 0,
      skipped: 0,
    });
    expect(twice.state.history).toEqual(once.history);
  });

  test("an invoice number for the same customer keeps the later copy; for another customer both stay", () => {
    const older = payment("1", {
      createdAt: "2026-12-01T10:00:00.000Z",
      invoice: invoice("2026-0001", "Kaviareň"),
    });
    const here = { ...empty, history: [older] };
    const later = payment("5", {
      amount: 99,
      createdAt: "2026-12-05T10:00:00.000Z",
      invoice: invoice("2026-0001", "Kaviareň"),
    });
    const same = mergeBackup(here, backupOf({ ...empty, history: [later] }));
    expect(same.state.history).toHaveLength(1);
    expect(same.state.history[0]).toMatchObject({ amount: 99, id: "1" });

    const clash = payment("6", { invoice: invoice("2026-0001", "Pekáreň") });
    const both = mergeBackup(here, backupOf({ ...empty, history: [clash] }));
    expect(both.counts.invoices).toBe(1);
    expect(
      both.state.history.map((entry) => entry.invoice?.customer.name)
    ).toEqual(["Kaviareň", "Pekáreň"]);
  });

  test("an entry whose id is taken here gets a new one", () => {
    const here = { ...empty, history: [payment("1")] };
    const other = payment("1", { iban: payment("2").iban });
    const { state } = mergeBackup(
      here,
      backupOf({ ...empty, history: [other] })
    );
    expect(state.history).toHaveLength(2);
    expect(new Set(state.history.map((entry) => entry.id)).size).toBe(2);
  });

  test("a design chosen here stays; templates join by id", () => {
    const here: BackupState = {
      ...empty,
      designs: {
        config: design("#aa0000"),
        templates: [{ config: design("#aa0000"), id: "t1", name: "Červený" }],
      },
    };
    const backup = backupOf({
      ...empty,
      designs: {
        config: design("#00aa00"),
        templates: [
          { config: design("#aa0000"), id: "t1", name: "Červený" },
          { config: design("#0000aa"), id: "t2", name: "Modrý" },
        ],
      },
    });
    const { counts, state } = mergeBackup(here, backup);
    expect(state.designs.config.fgFill).toEqual({
      color: "#aa0000",
      kind: "solid",
    });
    expect(state.designs.templates.map((template) => template.name)).toEqual([
      "Červený",
      "Modrý",
    ]);
    expect(state.designs.templates[0]?.id).toBe("t1");
    expect(counts.designs).toBe(1);
  });

  test("the default design here, with keys in another order, takes the backup's", () => {
    const { logo, ...rest } = structuredClone(DEFAULT_CUSTOMIZER_CONFIG);
    const here = {
      ...empty,
      designs: { config: { logo, ...rest }, templates: [] },
    };
    const backup = backupOf({
      ...empty,
      designs: { config: design("#00aa00"), templates: [] },
    });
    expect(mergeBackup(here, backup).state.designs.config.fgFill).toEqual({
      color: "#00aa00",
      kind: "solid",
    });
  });

  test("a supplier here stays; the numbering follows the later invoice", () => {
    const here: BackupState = {
      ...empty,
      invoiceProfile: {
        lastIssued: { issueDate: "2026-12-01", number: "2026-0003" },
        supplier: { ...emptySupplier("SK"), name: "Nový názov" },
      },
    };
    const backup = backupOf({
      ...empty,
      invoiceProfile: {
        lastIssued: { issueDate: "2026-12-10", number: "2026-0007" },
        supplier: { ...emptySupplier("SK"), name: "Starý názov" },
      },
    });
    const { invoiceProfile } = mergeBackup(here, backup).state;
    expect(invoiceProfile.supplier?.name).toBe("Nový názov");
    expect(invoiceProfile.lastIssued?.number).toBe("2026-0007");
  });

  test("a template id from the file never meets a row here", () => {
    const backup = backupOf({
      ...empty,
      designs: {
        config: design("#00aa00"),
        templates: [{ config: design("#0000aa"), id: "current", name: "X" }],
      },
    });
    const [template] = mergeBackup(empty, backup).state.designs.templates;
    expect(template?.id).not.toBe("current");
    expect(template?.name).toBe("X");
  });

  test("new plain payments fill only the room the limit leaves, and nothing here is evicted", () => {
    const here = {
      ...empty,
      history: Array.from({ length: 48 }, (_, index) =>
        payment(String(index), {
          createdAt: `2026-01-${String((index % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
          iban: `SK31120000001987426${String(index).padStart(5, "0")}`,
        })
      ),
    };
    const incoming = Array.from({ length: 5 }, (_, index) =>
      payment(`n${index}`, {
        createdAt: `2026-12-0${index + 1}T10:00:00.000Z`,
        iban: `CZ65080000001920001${String(index).padStart(5, "0")}`,
      })
    );
    const { counts, state } = mergeBackup(
      here,
      backupOf({ ...empty, history: incoming })
    );
    expect(counts.payments).toBe(2);
    expect(counts.overLimit).toBe(3);
    expect(state.history).toHaveLength(50);
    expect(state.history.slice(0, 2).map((entry) => entry.id)).toEqual([
      "n4",
      "n3",
    ]);
    for (const entry of here.history) {
      expect(state.history.some((kept) => kept.id === entry.id)).toBe(true);
    }
  });
});
