import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import path from "node:path";
import { file } from "bun";
import { readPdf } from "@/e2e/support/pdf-text";
import type { InvoiceDocument } from "./invoice-document";
import { invoiceDocument } from "./invoice-document";
import { buildInvoicePdf } from "./invoice-pdf";
import { sampleInvoice } from "./sample";

const PUBLIC = path.join(import.meta.dir, "../../public");
/** A single black pixel. */
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";

let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

beforeAll(() => {
  // The page fetches its fonts from /fonts; here they come from public/.
  const fromPublic = (url: unknown) =>
    Promise.resolve(new Response(file(path.join(PUBLIC, String(url)))));
  fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
    fromPublic as typeof fetch
  );
});
afterAll(() => fetchSpy.mockRestore());

async function print(
  doc: InvoiceDocument,
  qr: Parameters<typeof buildInvoicePdf>[1] = { dataUrl: PIXEL, ratio: 1 }
) {
  const blob = await buildInvoicePdf(doc, qr);
  expect(blob.type).toBe("application/pdf");
  const pdf = readPdf(new Uint8Array(await blob.arrayBuffer()));
  expect(pdf.valid).toBe(true);
  return pdf;
}

function sampleDocument(country: "SK" | "CZ", bilingual = false) {
  const { invoice, payment } = sampleInvoice(country);
  return invoiceDocument({ ...invoice, bilingual }, payment.format);
}

/** Every string the document wants printed. */
function printedStrings(doc: InvoiceDocument): string[] {
  return [
    doc.title,
    ...Object.values(doc.columns),
    ...[doc.supplier, doc.customer].flatMap((party) => [
      party.heading,
      party.name,
      ...party.lines,
    ]),
    ...[...doc.dates, ...doc.payment, doc.total].flatMap((row) => [
      row.label,
      row.value,
    ]),
    ...doc.items.flatMap((item) => Object.values(item)),
    ...doc.notes,
    doc.qrCaption,
  ];
}

describe("buildInvoicePdf", () => {
  test.each(["SK", "CZ"] as const)(
    "the %s invoice prints every string with its diacritics, on one page",
    async (country) => {
      const doc = sampleDocument(country);
      const { images, lines, pages } = await print(doc);
      expect(pages).toBe(1);
      expect(images).toBe(1);
      expect(
        printedStrings(doc).filter((text) => !lines.includes(text))
      ).toEqual([]);
    }
  );

  test("the letters the PDF base fonts lack come out as typed", async () => {
    const doc = sampleDocument("SK");
    const lower = "ľščťžýáíéúäňôďĺŕ ěřůó";
    const upper = "ĽŠČŤŽÝÁÍÉÚÄŇÔĎĹŔ ĚŘŮÓ";
    const { lines } = await print({
      ...doc,
      supplier: { ...doc.supplier, lines: [upper], name: lower },
    });
    expect(lines).toContain(lower);
    expect(lines).toContain(upper);
  });

  test("a bilingual invoice prints both titles", async () => {
    const { lines } = await print(sampleDocument("SK", true));
    expect(lines).toContain("Faktúra / Invoice VZOR-0001");
  });

  test("without a QR there is no image and no invitation to scan", async () => {
    const doc = sampleDocument("SK");
    const { images, lines } = await print(doc, null);
    expect(images).toBe(0);
    expect(lines).not.toContain(doc.qrCaption);
  });

  test("items that do not fit continue on the next page under the same header", async () => {
    const doc = sampleDocument("SK");
    const [item] = doc.items;
    const items = Array.from({ length: 60 }, (_, index) => ({
      ...item,
      description: `Položka ${index + 1}`,
    }));
    const { lines, pages } = await print({ ...doc, items });
    expect(pages).toBeGreaterThan(1);
    const descriptions = lines.filter((line) => line.startsWith("Položka "));
    expect(descriptions).toEqual(items.map(({ description }) => description));
    const headers = lines.filter((line) => line === doc.columns.unitPrice);
    expect(headers.length).toBeGreaterThan(1);
    expect(lines.filter((line) => line === doc.total.label)).toHaveLength(1);
  });

  test("a font that does not load fails instead of printing broken text", async () => {
    fetchSpy.mockResolvedValueOnce(new Response("", { status: 404 }));
    await expect(buildInvoicePdf(sampleDocument("SK"), null)).rejects.toThrow(
      "HTTP 404"
    );
  });
});
