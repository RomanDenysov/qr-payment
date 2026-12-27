import {
  isBic,
  isDigits,
  isHexColor,
  isIsoDate,
  MAX_AMOUNT,
  MAX_LENGTH,
  roundToCents,
} from "./field-rules";
import type { PaymentFormat } from "./format";
import { parseIban } from "./parse-iban";
import type { Currency, PaymentFormData } from "./schema";
import type { Periodicity } from "./standing-order";
import { hasPaymentDay, isPeriodicity, maxPaymentDay } from "./standing-order";

export interface ShareBranding {
  bgColor: string;
  centerText: string;
  fgColor: string;
}

export interface SharePayload {
  branding: ShareBranding;
  payment: PaymentFormData;
}

interface CompactPayload {
  a?: number;
  b?: string;
  bg?: string;
  c?: string;
  ct?: string;
  dd?: string;
  f: string;
  fg?: string;
  i: string;
  inv?: string;
  ip?: 1;
  ks?: string;
  n?: string;
  pc?: string;
  pd?: string;
  pl?: string;
  pn?: string;
  po?: string;
  rf?: string;
  ss?: string;
  vs?: string;
}

const DEFAULT_FG = "#000000";
const DEFAULT_BG = "#ffffff";
const DEFAULT_CENTER_TEXT = "Naskenujte\nbankovou\naplikáciou";

/** The customizer takes 50; anything far longer is not a caption. */
const MAX_CENTER_TEXT = 200;

const PLUS_RE = /\+/gu;
const SLASH_RE = /\//gu;
const TRAILING_EQ_RE = /[=]+$/u;
const DASH_RE = /-/gu;
const UNDERSCORE_RE = /_/gu;

function toBase64Url(str: string): string {
  return btoa(str)
    .replace(PLUS_RE, "-")
    .replace(SLASH_RE, "_")
    .replace(TRAILING_EQ_RE, "");
}

function fromBase64Url(str: string): string {
  const padded = str.replace(DASH_RE, "+").replace(UNDERSCORE_RE, "/");
  const pad = padded.length % 4;
  return atob(pad ? padded + "=".repeat(4 - pad) : padded);
}

/** Optional string payment fields -> their compact share-link keys. */
const SHARE_STRING_FIELDS: [keyof PaymentFormData, keyof CompactPayload][] = [
  ["variableSymbol", "vs"],
  ["specificSymbol", "ss"],
  ["constantSymbol", "ks"],
  ["recipientName", "n"],
  ["paymentNote", "pn"],
  ["bic", "b"],
  ["paymentDueDate", "dd"],
  ["invoiceId", "inv"],
  ["spaydReference", "rf"],
  ["purposeCode", "pc"],
  ["periodicity", "po"],
  ["standingOrderDay", "pd"],
  ["standingOrderLastDate", "pl"],
];

export function encodeShareData(
  payment: PaymentFormData,
  branding: ShareBranding
): string {
  const compact: CompactPayload = {
    f: payment.format,
    i: payment.iban,
    ...(payment.amount && { a: payment.amount }),
  };

  const compactRecord = compact as unknown as Record<string, string>;
  for (const [src, dest] of SHARE_STRING_FIELDS) {
    const value = payment[src];
    if (typeof value === "string" && value) {
      compactRecord[dest] = value;
    }
  }

  if (payment.instantPayment) {
    compact.ip = 1;
  }
  if (payment.currency && payment.currency !== "EUR") {
    compact.c = payment.currency;
  }

  if (branding.fgColor !== DEFAULT_FG) {
    compact.fg = branding.fgColor;
  }
  if (branding.bgColor !== DEFAULT_BG) {
    compact.bg = branding.bgColor;
  }
  if (branding.centerText !== DEFAULT_CENTER_TEXT) {
    compact.ct = branding.centerText;
  }

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  const binary = String.fromCharCode(...bytes);
  return toBase64Url(binary);
}

/** What a link may hold: any JSON, whoever wrote it. */
type Untrusted = Partial<Record<keyof CompactPayload, unknown>>;

/** Optional fields: a value the field cannot hold is left out. */
function readText(
  value: unknown,
  max: number,
  isAllowed: (text: string) => boolean = () => true
): string | undefined {
  return typeof value === "string" &&
    value !== "" &&
    value.length <= max &&
    isAllowed(value)
    ? value
    : undefined;
}

function readDate(value: unknown): string | undefined {
  return readText(value, 10, isIsoDate);
}

/** Null when the amount is there but cannot be trusted. */
function readAmount(value: unknown): number | null {
  if (value === undefined || value === null || value === 0) {
    return 0;
  }
  if (typeof value !== "number" || !(value > 0 && value <= MAX_AMOUNT)) {
    return null;
  }
  // As encoded, so the page shows the amount that is in the QR.
  return roundToCents(value) || null;
}

function readCurrency(value: unknown, format: PaymentFormat): Currency | null {
  if (value === undefined || value === null || value === "EUR") {
    return "EUR";
  }
  return value === "CZK" && format !== "epc" ? "CZK" : null;
}

type StandingOrder = Pick<
  PaymentFormData,
  "periodicity" | "standingOrderDay" | "standingOrderLastDate"
>;

function isPaymentDay(value: string, periodicity: Periodicity): boolean {
  const day = Number(value);
  return isDigits(value) && day >= 1 && day <= maxPaymentDay(periodicity);
}

/**
 * All or nothing: a standing order that lost its end date would never stop,
 * so one with any unusable part falls back to a one-off payment.
 */
function readStandingOrder(
  compact: Untrusted,
  dueDate: string | undefined
): StandingOrder {
  const { po: periodicity, pd: day, pl: lastDate } = compact;
  if (!isPeriodicity(periodicity)) {
    return {};
  }
  const standingOrder: StandingOrder = {
    periodicity,
    standingOrderDay: hasPaymentDay(periodicity)
      ? readText(day, 2, (text) => isPaymentDay(text, periodicity))
      : undefined,
    standingOrderLastDate: readDate(lastDate),
  };
  const lostDay =
    day && hasPaymentDay(periodicity) && !standingOrder.standingOrderDay;
  const lostEnd = lastDate && !standingOrder.standingOrderLastDate;
  const endsBeforeStart =
    dueDate !== undefined &&
    standingOrder.standingOrderLastDate !== undefined &&
    standingOrder.standingOrderLastDate < dueDate;
  return lostDay || lostEnd || endsBeforeStart ? {} : standingOrder;
}

/** Both colors or neither: the default for one could hide the other. */
function readBranding(compact: Untrusted): ShareBranding {
  const { fg = DEFAULT_FG, bg = DEFAULT_BG, ct } = compact;
  const colors =
    isHexColor(fg) && isHexColor(bg)
      ? { fgColor: fg, bgColor: bg }
      : { fgColor: DEFAULT_FG, bgColor: DEFAULT_BG };
  const centerText =
    typeof ct === "string" && ct.length <= MAX_CENTER_TEXT
      ? ct
      : DEFAULT_CENTER_TEXT;
  return { ...colors, centerText };
}

function isFormat(value: unknown): value is PaymentFormat {
  return value === "bysquare" || value === "epc" || value === "spayd";
}

/**
 * Who gets how much must be right, or there is no payment: a bad format,
 * IBAN, amount or currency gives null. A bad optional detail is left out.
 */
function readSharePayload(compact: Untrusted): SharePayload | null {
  const { f: format, i: iban } = compact;
  if (!isFormat(format) || typeof iban !== "string" || !parseIban(iban)) {
    return null;
  }
  const amount = readAmount(compact.a);
  const currency = readCurrency(compact.c, format);
  if (amount === null || currency === null) {
    return null;
  }
  const paymentDueDate = readDate(compact.dd);
  const digits = (value: unknown, max: number) =>
    readText(value, max, isDigits);

  return {
    payment: {
      format,
      iban,
      amount,
      currency,
      variableSymbol: digits(compact.vs, MAX_LENGTH.variableSymbol),
      specificSymbol: digits(compact.ss, MAX_LENGTH.specificSymbol),
      constantSymbol: digits(compact.ks, MAX_LENGTH.constantSymbol),
      recipientName: readText(compact.n, MAX_LENGTH.recipientName),
      paymentNote: readText(compact.pn, MAX_LENGTH.paymentNote),
      bic: readText(compact.b, MAX_LENGTH.bic, isBic),
      paymentDueDate,
      invoiceId: readText(compact.inv, MAX_LENGTH.invoiceId),
      spaydReference: digits(compact.rf, MAX_LENGTH.spaydReference),
      purposeCode: readText(compact.pc, MAX_LENGTH.purposeCode),
      instantPayment: compact.ip === 1,
      ...readStandingOrder(compact, paymentDueDate),
    },
    branding: readBranding(compact),
  };
}

export function decodeShareData(encoded: string): SharePayload | null {
  try {
    const binary = fromBase64Url(encoded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const compact: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof compact === "object" && compact !== null
      ? readSharePayload(compact)
      : null;
  } catch (error) {
    console.error("[decodeShareData] Failed to decode share link", error, {
      encodedLength: encoded.length,
    });
    return null;
  }
}
