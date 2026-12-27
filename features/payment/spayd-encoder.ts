import { electronicFormatIBAN } from "ibantools";
import { collapseWhitespace, stripDiacritics } from "@/lib/sanitize";
import { isIsoDate, MAX_LENGTH, SPAYD_MAX_LENGTH } from "./field-rules";
import { SpaydPayloadTooLargeError } from "./spayd-payload-error";

export { SpaydPayloadTooLargeError } from "./spayd-payload-error";

interface SpaydInput {
  /** In whole cents, see `buildQrPayload`. */
  amount?: number;
  bic?: string;
  constantSymbol?: string;
  currency?: string;
  dueDate?: string;
  iban: string;
  /** Requests an instant payment (SPAYD `PT:IP`) where the bank supports it. */
  instantPayment?: boolean;
  paymentNote?: string;
  recipientName?: string;
  reference?: string;
  specificSymbol?: string;
  variableSymbol?: string;
}

const MAX_BYTES = 360;
/** `*` separates fields, `+` the BIC, and `%` starts an escape; the rest of printable ASCII is written as is. */
const ESCAPED_RE = /[*+%]|[^\x20-\x7E]+/gu;
const NON_ASCII_RE = /[^\x20-\x7E]/u;
const SPECIAL_ESCAPES: Record<string, string> = {
  "*": "%2A",
  "+": "%2B",
  "%": "%25",
};

function escapeValue(value: string): string {
  return value.replace(
    ESCAPED_RE,
    (chars) => SPECIAL_ESCAPES[chars] ?? encodeURIComponent(chars)
  );
}

/**
 * The limits of SPAYD count the value as written, where "á" takes six
 * characters. Diacritics stay while they fit and are dropped otherwise. A
 * text over the limit by itself is cut, as the API documents. One that is too
 * long because of its escapes (Cyrillic) is refused at any length: cutting it
 * would leave a few letters of a name.
 */
function fitText(
  text: string,
  field: "recipientName" | "paymentNote"
): string | undefined {
  const max = SPAYD_MAX_LENGTH[field];
  const clean = collapseWhitespace(text.toWellFormed());
  const chars = [...clean];
  const cut = chars.slice(0, max).join("");
  const escaped = escapeValue(cut);
  if (escaped.length <= max) {
    return escaped || undefined;
  }
  const plain = [...stripDiacritics(cut)];
  let plainEscaped = escapeValue(plain.join(""));
  const cuttable = chars.length > max && !NON_ASCII_RE.test(plain.join(""));
  while (cuttable && plainEscaped.length > max) {
    plain.pop();
    plainEscaped = escapeValue(plain.join(""));
  }
  if (plainEscaped.length > max) {
    throw new SpaydPayloadTooLargeError(plainEscaped.length, field);
  }
  return plainEscaped;
}

/**
 * Short Payment Descriptor: `SPD*1.0*ACC:CZ...*AM:450.00*CC:CZK*...`.
 * Written here because @spayd/core refuses amounts under 1 and symbols that
 * start with a zero, such as the constant symbol 0308.
 */
export function encodeSpaydQr(input: SpaydInput): string {
  const iban = electronicFormatIBAN(input.iban) ?? input.iban;
  const fields: [string, string | undefined][] = [
    ["ACC", input.bic ? `${iban}+${input.bic}` : iban],
    // The form sends 0 for "no amount", and SPAYD has no AM:0.00.
    ["AM", input.amount ? input.amount.toFixed(2) : undefined],
    ["CC", input.currency ?? "CZK"],
    ["RF", input.reference?.slice(0, MAX_LENGTH.spaydReference)],
    ["RN", fitText(input.recipientName ?? "", "recipientName")],
    [
      "DT",
      input.dueDate && isIsoDate(input.dueDate)
        ? input.dueDate.replaceAll("-", "")
        : undefined,
    ],
    ["PT", input.instantPayment ? "IP" : undefined],
    ["MSG", fitText(input.paymentNote ?? "", "paymentNote")],
    // Czech payment symbols go into the extended `X-` attributes.
    ["X-VS", input.variableSymbol],
    ["X-SS", input.specificSymbol],
    ["X-KS", input.constantSymbol],
  ];
  const payload = [
    "SPD*1.0",
    ...fields.flatMap(([key, value]) => (value ? [`${key}:${value}`] : [])),
  ].join("*");

  const byteLength = new TextEncoder().encode(payload).length;
  if (byteLength > MAX_BYTES) {
    throw new SpaydPayloadTooLargeError(byteLength);
  }

  return payload;
}
