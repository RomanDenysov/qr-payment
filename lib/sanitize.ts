/**
 * Letters that Unicode does not split into a base letter and a mark, and the
 * German umlauts, which are written out. Punctuation that word processors put
 * in is mapped to its plain form.
 */
const ASCII_MAP: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ø: "o",
  Ø: "O",
  æ: "ae",
  Æ: "Ae",
  œ: "oe",
  Œ: "Oe",
  ı: "i",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "Th",
  "–": "-",
  "—": "-",
  "‘": "'",
  "’": "'",
  "‚": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "…": "...",
  "€": "EUR",
};

const NON_ASCII_RE = /[^\x20-\x7E]/gu;
const WHITESPACE_RE = /\s+/gu;
const COMBINING_MARKS_RE = /[\u0300-\u036f]/gu;

/** "Žltý kôň" → "Zlty kon". Letters of other scripts stay. */
export function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(COMBINING_MARKS_RE, "")
    .normalize("NFC");
}

/** One line of text: line breaks, tabs and special spaces become one space. */
export function collapseWhitespace(input: string): string {
  return input.replace(WHITESPACE_RE, " ").trim();
}

/**
 * Text as an EPC QR carries it: printable ASCII on one line. Diacritics are
 * dropped or written out (č→c, ä→ae, ł→l); what has no Latin form is removed,
 * so check what is left (`epcTextProblem`) before encoding it.
 */
export function sanitizeForEpc(input: string): string {
  const mapped = collapseWhitespace(input)
    .normalize("NFC")
    .replace(NON_ASCII_RE, (ch) => ASCII_MAP[ch] ?? ch);
  return collapseWhitespace(stripDiacritics(mapped).replace(NON_ASCII_RE, ""));
}
