import { friendlyFormatIBAN } from "ibantools";
import type { PaymentFormat } from "@/features/payment/format";
import { FORMAT_LABELS } from "@/features/payment/format";
import {
  dueDate,
  invoiceLanguage,
  invoiceTotal,
  invoiceVs,
  isCrossBorder,
  lineTotal,
  printedItems,
  supplyDate,
} from "./invoice";
import type { LabelKey } from "./labels";
import {
  countryName,
  formatDate,
  formatMoney,
  formatQuantity,
  labeler,
  vatIdLabelKey,
} from "./labels";
import type { Invoice, InvoiceLanguage, Party } from "./types";

export interface Row {
  label: string;
  value: string;
}

export interface PartyBlock {
  heading: string;
  lines: string[];
  name: string;
}

export interface DocumentItem {
  description: string;
  quantity: string;
  total: string;
  unitPrice: string;
}

/**
 * What the invoice says, in its own language, laid out the same in the
 * preview and in the PDF: both draw this, so they cannot drift apart.
 */
export interface InvoiceDocument {
  columns: Record<"description" | "quantity" | "total" | "unitPrice", string>;
  customer: PartyBlock;
  dates: Row[];
  fileName: string;
  items: DocumentItem[];
  language: InvoiceLanguage;
  /** "Dodávateľ nie je platiteľ DPH." or the reverse charge line. */
  notes: string[];
  payment: Row[];
  /** Under the QR: the format, so the payer knows what their bank reads. */
  qrCaption: string;
  scanHint: string;
  supplier: PartyBlock;
  title: string;
  total: Row;
}

// ASCII only: Chromium drops a download name with "ú" in some setups and saves "download".
const FILE_NAME_UNSAFE = /[^A-Za-z0-9._-]+/gu;
const COMBINING_MARKS = /\p{M}/gu;

/**
 * The ids the form asks for in the party's country: IČO in SK and CZ, DIČ
 * in SK, a VAT id anywhere. A field hidden after switching the country
 * keeps its value in the draft but is not printed.
 */
function idLine(party: Party, label: (key: LabelKey) => string): string | null {
  const domestic = party.country === "SK" || party.country === "CZ";
  const parts = [
    domestic && party.ico.trim() ? `${label("ico")} ${party.ico.trim()}` : null,
    party.dic.trim() && party.country === "SK"
      ? `${label("dic")} ${party.dic.trim()}`
      : null,
    party.vatId.trim()
      ? `${label(vatIdLabelKey(party))} ${party.vatId.trim()}`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function partyBlock(
  party: Party,
  heading: string,
  label: (key: LabelKey) => string,
  showCountry: boolean,
  language: InvoiceLanguage,
  extra: string[] = []
): PartyBlock {
  const city = [
    party.city.trim(),
    showCountry ? countryName(party.country, language) : "",
  ]
    .filter(Boolean)
    .join(", ");
  return {
    heading,
    lines: [party.street.trim(), city, idLine(party, label), ...extra].filter(
      (line): line is string => Boolean(line)
    ),
    name: party.name.trim(),
  };
}

export function invoiceDocument(
  invoice: Invoice,
  format: PaymentFormat
): InvoiceDocument {
  const language = invoiceLanguage(invoice);
  const label = labeler(language, invoice.bilingual);
  const money = (value: number) =>
    formatMoney(value, invoice.currency, language);
  const abroad = isCrossBorder(invoice);
  const { customer, supplier } = invoice;
  const number = invoice.number.trim();

  // The delivery date is printed even when it is the issue date: Slovak
  // accountants look for it, and it dates the supply for e-invoice rules.
  const dates: Row[] = [
    { label: label("issueDate"), value: formatDate(invoice.issueDate) },
    { label: label("deliveryDate"), value: formatDate(supplyDate(invoice)) },
    { label: label("dueDate"), value: formatDate(dueDate(invoice)) },
  ];

  const payment: Row[] = [
    { label: label("paymentMethod"), value: label("bankTransfer") },
    {
      label: label("iban"),
      value: friendlyFormatIBAN(supplier.iban) ?? supplier.iban,
    },
  ];
  if (supplier.bic.trim()) {
    payment.push({ label: label("bic"), value: supplier.bic.trim() });
  }
  if (format === "epc") {
    payment.push({ label: label("reference"), value: number });
  } else if (invoiceVs(invoice)) {
    payment.push({ label: label("vs"), value: invoiceVs(invoice) });
  }

  const notes: string[] = [];
  if (abroad) {
    notes.push(label("reverseCharge"));
  } else if (supplier.vatPayer === false) {
    notes.push(label("nonPayer"));
  }

  return {
    columns: {
      description: label("description"),
      quantity: label("quantity"),
      total: label("total"),
      unitPrice: label("unitPrice"),
    },
    customer: partyBlock(
      // A private person has no ids, whatever a business left in the fields.
      customer.kind === "person"
        ? { ...customer, dic: "", ico: "", vatId: "" }
        : customer,
      label("customer"),
      label,
      customer.kind === "business" && abroad,
      language
    ),
    dates,
    fileName: `${label("title").split(" / ")[0]}-${number || "draft"}.pdf`
      .normalize("NFD")
      .replace(COMBINING_MARKS, "")
      .replace(FILE_NAME_UNSAFE, "-"),
    items: printedItems(invoice.items).map((item) => ({
      description: item.description.trim(),
      quantity: [formatQuantity(item.quantity, language), item.unit.trim()]
        .filter(Boolean)
        .join(" "),
      total: money(lineTotal(item)),
      unitPrice: money(item.unitPrice),
    })),
    language,
    notes,
    payment,
    qrCaption: FORMAT_LABELS[format],
    scanHint: label("scanHint"),
    supplier: partyBlock(
      supplier,
      label("supplier"),
      label,
      abroad,
      language,
      supplier.register.trim() ? [supplier.register.trim()] : []
    ),
    title: `${label("title")} ${number}`.trim(),
    total: {
      label: label("totalDue"),
      value: money(invoiceTotal(invoice.items)),
    },
  };
}
