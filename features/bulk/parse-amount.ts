import type { Currency } from "@/features/payment/schema";

export type AmountProblem =
  /** Not a number at all, or thousands grouped wrong. */
  | "unreadable"
  /** "1,234": a thousand, or one and three decimals. */
  | "ambiguous"
  | "tooManyDecimals"
  /** Zero or negative. */
  | "notPositive";

export type ParsedAmount =
  /** No `amount` for an empty cell. `currency` when it is written next to the number. */
  | { amount?: number; currency?: Currency; ok: true }
  | { ok: false; problem: AmountProblem };

const CURRENCY_NAMES: Record<string, Currency> = {
  "€": "EUR",
  czk: "CZK",
  eur: "EUR",
  kc: "CZK",
  kč: "CZK",
};

const PREFIX_CURRENCY_RE = /^(?<name>€|eur|czk|kč|kc)\s*(?=[\d-])/iu;
const SUFFIX_CURRENCY_RE = /(?<=[\d-])\s*(?<name>€|eur|czk|kč|kc)\.?$/iu;
/** "1500,-": the Czech and Slovak way to write no cents. */
const NO_CENTS_RE = /(?<=\d),(?:-{1,2}|–|—)$/u;
const NEGATIVE_RE = /^[-−]\s*\d/u;
const MINUS_RE = /^[-−]\s*/u;
const SPACE_RE = /\s/gu;
const NON_DIGITS_RE = /\D/gu;

/** One separator and exactly three digits after 1 to 3 that could be thousands. */
const AMBIGUOUS_RE = /^[1-9]\d{0,2}[.,]\d{3}$/u;
/** Digits, then an optional decimal part. */
const PLAIN_RE = /^(?<whole>\d+)(?:[.,](?<decimals>\d+))?$/u;
/** Thousands split by a space or an apostrophe, always the same one. */
const SPACED_RE =
  /^(?<whole>[1-9]\d{0,2}(?<group>[ '’])\d{3}(?:\k<group>\d{3})*)(?:[.,](?<decimals>\d+))?$/u;
/** 1.234,56 and 1.234.567 */
const DOTTED_RE = /^(?<whole>[1-9]\d{0,2}(?:\.\d{3})+)(?:,(?<decimals>\d+))?$/u;
/** 1,234.56 and 1,234,567 */
const COMMA_RE = /^(?<whole>[1-9]\d{0,2}(?:,\d{3})+)(?:\.(?<decimals>\d+))?$/u;

/** The currency a cell names, by its code or sign in any case. */
export function parseCurrency(text: string): Currency | null {
  return CURRENCY_NAMES[text.trim().toLowerCase()] ?? null;
}

function fail(problem: AmountProblem): ParsedAmount {
  return { ok: false, problem };
}

/**
 * Reads an amount from a spreadsheet. A payment depends on it, so whatever
 * can be read in two ways is a problem for the user to settle, never a guess.
 */
export function parseAmount(raw: string): ParsedAmount {
  // Covers the no-break, narrow and thin spaces that spreadsheets group with.
  let text = raw.replace(SPACE_RE, " ").trim();
  if (!text) {
    return { ok: true };
  }
  const name = (PREFIX_CURRENCY_RE.exec(text) ?? SUFFIX_CURRENCY_RE.exec(text))
    ?.groups?.name;
  const trailing = SUFFIX_CURRENCY_RE.exec(text)?.groups?.name;
  if (name && trailing && parseCurrency(name) !== parseCurrency(trailing)) {
    return fail("unreadable");
  }
  const currency = name ? (parseCurrency(name) ?? undefined) : undefined;
  text = text
    .replace(PREFIX_CURRENCY_RE, "")
    .replace(SUFFIX_CURRENCY_RE, "")
    .replace(NO_CENTS_RE, "");

  const negative = NEGATIVE_RE.test(text);
  if (negative) {
    text = text.replace(MINUS_RE, "");
  }
  if (AMBIGUOUS_RE.test(text)) {
    return fail(negative ? "notPositive" : "ambiguous");
  }
  const groups = (
    PLAIN_RE.exec(text) ??
    SPACED_RE.exec(text) ??
    DOTTED_RE.exec(text) ??
    COMMA_RE.exec(text)
  )?.groups;
  if (!groups) {
    return fail("unreadable");
  }
  if (negative) {
    return fail("notPositive");
  }
  const { whole, decimals = "" } = groups;
  if (decimals.length > 2) {
    return fail("tooManyDecimals");
  }
  const amount = Number(
    `${whole.replace(NON_DIGITS_RE, "")}.${decimals || "0"}`
  );
  return amount > 0 ? { amount, currency, ok: true } : fail("notPositive");
}
