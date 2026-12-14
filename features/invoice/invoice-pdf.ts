import type { jsPDF } from "jspdf";
import type { InvoiceDocument, PartyBlock, Row } from "./invoice-document";

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const MM_PER_PT = 25.4 / 72;
const LINE = 1.4;
const QR_W = 38;
/** Room the payment block needs at the bottom of the last page. */
const FOOT = PAGE_H - MARGIN;

const INK: [number, number, number] = [10, 10, 10];
const MUTED: [number, number, number] = [82, 82, 82];
const RULE: [number, number, number] = [229, 229, 229];

/** Item table columns, right edges in mm. */
const COL_QTY = MARGIN + 112;
const COL_PRICE = MARGIN + 144;
const COL_TOTAL = MARGIN + CONTENT_W;
/** Widest the description wraps at; a long quantity ("1 000,5 hod") takes some of it. */
const DESCRIPTION_W = 98;
const COLUMN_GAP = 4;

/**
 * Geist covers Slovak and Czech (č, ľ, ř, ů…), which the PDF base fonts do
 * not. Fetched only when a PDF is made; jsPDF embeds just the glyphs used.
 */
const FONTS = [
  { file: "Geist-Regular.ttf", style: "normal" },
  { file: "Geist-SemiBold.ttf", style: "bold" },
] as const;

async function fontBase64(file: string): Promise<string> {
  const response = await fetch(`/fonts/${file}`);
  if (!response.ok) {
    throw new Error(`Font ${file}: HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  const chunk = 0x80_00;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function lineHeight(size: number): number {
  return size * MM_PER_PT * LINE;
}

class Writer {
  y = MARGIN;
  readonly doc: jsPDF;

  constructor(doc: jsPDF) {
    this.doc = doc;
  }

  style(size: number, bold = false, color = INK): void {
    this.doc.setFont("Geist", bold ? "bold" : "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(...color);
  }

  /** Wrapped text at x; returns its height. */
  block(text: string, x: number, y: number, width: number, size: number) {
    const lines = this.doc.splitTextToSize(text, width) as string[];
    this.doc.text(lines, x, y, { baseline: "top", lineHeightFactor: LINE });
    return lines.length * lineHeight(size);
  }

  rule(y: number, color = RULE, width = 0.2): void {
    this.doc.setDrawColor(...color);
    this.doc.setLineWidth(width);
    this.doc.line(MARGIN, y, MARGIN + CONTENT_W, y);
  }

  newPage(): void {
    this.doc.addPage();
    this.y = MARGIN;
  }
}

/** Labels in one column, values after the widest label: bilingual labels run past 40 mm. */
function drawRows(w: Writer, rows: Row[], x: number, y: number): number {
  w.style(8.5, false, MUTED);
  const labelW = Math.max(
    38,
    ...rows.map((row) => w.doc.getTextWidth(row.label) + 4)
  );
  let top = y;
  for (const row of rows) {
    w.style(8.5, false, MUTED);
    w.doc.text(row.label, x, top, { baseline: "top" });
    w.style(8.5);
    w.doc.text(row.value, x + labelW, top, { baseline: "top" });
    top += lineHeight(8.5);
  }
  return top - y;
}

function drawParty(w: Writer, party: PartyBlock, x: number, y: number) {
  const width = CONTENT_W / 2 - 6;
  let top = y;
  w.style(8, false, MUTED);
  w.doc.text(party.heading, x, top, { baseline: "top" });
  top += lineHeight(8) + 1;
  w.style(10.5, true);
  top += w.block(party.name || "-", x, top, width, 10.5);
  w.style(8.5);
  for (const line of party.lines) {
    top += w.block(line, x, top, width, 8.5);
  }
  return top - y;
}

function drawItemsHeader(w: Writer, doc: InvoiceDocument): void {
  w.style(8, false, MUTED);
  const top = w.y;
  w.doc.text(doc.columns.description, MARGIN, top, { baseline: "top" });
  w.doc.text(doc.columns.quantity, COL_QTY, top, {
    align: "right",
    baseline: "top",
  });
  w.doc.text(doc.columns.unitPrice, COL_PRICE, top, {
    align: "right",
    baseline: "top",
  });
  w.doc.text(doc.columns.total, COL_TOTAL, top, {
    align: "right",
    baseline: "top",
  });
  w.y += lineHeight(8) + 1.5;
  w.rule(w.y, INK, 0.3);
  w.y += 2;
}

function drawItems(w: Writer, doc: InvoiceDocument): void {
  drawItemsHeader(w, doc);
  w.style(9);
  const widestQuantity = Math.max(
    0,
    ...doc.items.map((item) => w.doc.getTextWidth(item.quantity))
  );
  const descriptionW = Math.min(
    DESCRIPTION_W,
    COL_QTY - MARGIN - widestQuantity - COLUMN_GAP
  );
  for (const item of doc.items) {
    w.style(9);
    const lines = w.doc.splitTextToSize(
      item.description,
      descriptionW
    ) as string[];
    const height = lines.length * lineHeight(9) + 3;
    if (w.y + height > FOOT) {
      w.newPage();
      drawItemsHeader(w, doc);
      w.style(9);
    }
    w.doc.text(lines, MARGIN, w.y, { baseline: "top", lineHeightFactor: LINE });
    w.doc.text(item.quantity, COL_QTY, w.y, {
      align: "right",
      baseline: "top",
    });
    w.doc.text(item.unitPrice, COL_PRICE, w.y, {
      align: "right",
      baseline: "top",
    });
    w.doc.text(item.total, COL_TOTAL, w.y, { align: "right", baseline: "top" });
    w.y += height - 1;
    w.rule(w.y);
    w.y += 2;
  }
  if (w.y + lineHeight(12) + 1 > FOOT) {
    w.newPage();
  }
  w.style(12, true);
  w.y += 1;
  w.doc.text(doc.total.label, MARGIN, w.y, { baseline: "top" });
  w.doc.text(doc.total.value, COL_TOTAL, w.y, {
    align: "right",
    baseline: "top",
  });
  w.y += lineHeight(12) + 4;
}

function drawPayment(
  w: Writer,
  doc: InvoiceDocument,
  qr: { dataUrl: string; ratio: number } | null
): void {
  const qrHeight = qr ? QR_W * qr.ratio : 0;
  const notesW = CONTENT_W - QR_W - 10;
  w.style(7);
  const hintLines = (w.doc.splitTextToSize(doc.scanHint, QR_W + 8) as string[])
    .length;
  const qrBlockH = qr ? qrHeight + 4.5 + hintLines * lineHeight(7) : 0;
  w.style(8.5, true);
  const notesH = doc.notes.reduce(
    (sum, note) =>
      sum +
      (w.doc.splitTextToSize(note, notesW) as string[]).length *
        lineHeight(8.5),
    0
  );
  const textH = doc.payment.length * lineHeight(8.5) + 3 + notesH;
  // The block sits at the bottom of the last page, on a new page if the
  // items leave no room for it (a framed QR is taller).
  const blockH = Math.max(qrBlockH, textH) + 4;
  if (w.y + blockH > FOOT) {
    w.newPage();
  }
  const top = Math.max(w.y + 4, FOOT - Math.max(qrBlockH, textH));
  w.rule(top - 4);
  let y = top + drawRows(w, doc.payment, MARGIN, top) + 3;
  for (const note of doc.notes) {
    w.style(8.5, true);
    y += w.block(note, MARGIN, y, notesW, 8.5);
  }
  if (qr) {
    const x = MARGIN + CONTENT_W - QR_W;
    w.doc.addImage(
      qr.dataUrl,
      "PNG",
      x,
      top,
      QR_W,
      qrHeight,
      undefined,
      "FAST"
    );
    w.style(7, false, MUTED);
    w.doc.text(doc.qrCaption, x + QR_W / 2, top + qrHeight + 1.5, {
      align: "center",
      baseline: "top",
    });
    w.doc.text(doc.scanHint, x + QR_W / 2, top + qrHeight + 4.5, {
      align: "center",
      baseline: "top",
      maxWidth: QR_W + 8,
    });
  }
}

/**
 * An A4 invoice with vector text in the invoice's language and the payment
 * QR printed at 38 mm, the size the invoice preview shows.
 */
export async function buildInvoicePdf(
  doc: InvoiceDocument,
  qr: { dataUrl: string; ratio: number } | null
): Promise<Blob> {
  const [{ jsPDF: JsPdf }, ...fonts] = await Promise.all([
    import("jspdf"),
    ...FONTS.map((font) => fontBase64(font.file)),
  ]);
  const pdf = new JsPdf({ format: "a4", orientation: "portrait", unit: "mm" });
  FONTS.forEach((font, index) => {
    pdf.addFileToVFS(font.file, fonts[index] as string);
    pdf.addFont(font.file, "Geist", font.style);
  });
  pdf.setProperties({ title: doc.title });
  const w = new Writer(pdf);

  w.style(18, true);
  w.doc.text(doc.title, MARGIN, w.y, { baseline: "top" });
  w.y += lineHeight(18) + 2;
  w.y += drawRows(w, doc.dates, MARGIN, w.y) + 8;

  const partyTop = w.y;
  const supplierH = drawParty(w, doc.supplier, MARGIN, partyTop);
  const customerH = drawParty(
    w,
    doc.customer,
    MARGIN + CONTENT_W / 2 + 6,
    partyTop
  );
  w.y = partyTop + Math.max(supplierH, customerH) + 10;

  drawItems(w, doc);
  drawPayment(w, doc, qr);
  return pdf.output("blob");
}
