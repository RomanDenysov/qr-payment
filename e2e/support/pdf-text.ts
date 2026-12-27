import { inflateSync } from "node:zlib";

const PAGE = /\/Type\s*\/Page\b[^>]*?\/Contents (?<contents>\d+) 0 R/gu;
const IMAGE = /\/Subtype\s*\/Image/gu;
const GLYPH = /.{4}/gu;
const OBJECT = /(?<id>\d+) 0 obj\s(?<body>[\s\S]*?)\sendobj/gu;
const STREAM = /stream\r?\n(?<data>[\s\S]*?)\r?\nendstream/u;
const FONT_REF = /\/(?<name>F\d+)\s+(?<id>\d+) 0 R/gu;
const TO_UNICODE = /\/ToUnicode (?<id>\d+) 0 R/u;
const MAPPING = /<(?<glyph>[0-9a-f]{4})>\s*<(?<code>[0-9a-f]{4,})>/giu;
const TEXT_OPERATOR =
  /\/(?<font>F\d+) [\d.]+ Tf|<(?<hex>[0-9a-f]+)> Tj|\((?<plain>(?:\\.|[^\\)])*)\) Tj/giu;
const ESCAPED = /\\(?<char>.)/gu;

type Objects = Map<string, string>;

/** The content of an object's stream, unpacked. */
function streamOf(body = ""): string {
  const data = STREAM.exec(body)?.groups?.data ?? "";
  return body.includes("/FlateDecode")
    ? inflateSync(Buffer.from(data, "latin1")).toString("latin1")
    : data;
}

/** The characters of one embedded font by glyph number, or null for a base font. */
function glyphsOf(font: string, objects: Objects): Map<string, string> | null {
  const table = TO_UNICODE.exec(font)?.groups?.id;
  if (!table) {
    return null;
  }
  return new Map(
    [...streamOf(objects.get(table)).matchAll(MAPPING)].map(({ groups }) => [
      (groups?.glyph ?? "").toLowerCase(),
      String.fromCodePoint(Number.parseInt(groups?.code ?? "0", 16)),
    ])
  );
}

function fontsOf(file: string, objects: Objects) {
  return new Map(
    [...file.matchAll(FONT_REF)].map(({ groups }) => [
      groups?.name ?? "",
      glyphsOf(objects.get(groups?.id ?? "") ?? "", objects),
    ])
  );
}

function linesOf(page: string, fonts: ReturnType<typeof fontsOf>): string[] {
  const lines: string[] = [];
  let glyphs: Map<string, string> | null = null;
  for (const { groups } of page.matchAll(TEXT_OPERATOR)) {
    if (groups?.font) {
      glyphs = fonts.get(groups.font) ?? null;
    } else if (groups?.hex) {
      lines.push(readHex(groups.hex, glyphs));
    } else {
      lines.push((groups?.plain ?? "").replace(ESCAPED, "$<char>"));
    }
  }
  return lines;
}

function readHex(hex: string, glyphs: Map<string, string> | null): string {
  const numbers = hex.toLowerCase().match(GLYPH) ?? [];
  return numbers.map((number) => glyphs?.get(number) ?? "?").join("");
}

/**
 * Reads back a PDF written by jsPDF: its page count, image count and lines
 * of text in the order they were drawn. Embedded fonts write glyph numbers,
 * which their ToUnicode table turns into characters, the same way a PDF
 * viewer copies text.
 */
export function readPdf(bytes: Uint8Array) {
  const file = Buffer.from(bytes).toString("latin1");
  const objects: Objects = new Map(
    [...file.matchAll(OBJECT)].map(({ groups }) => [
      groups?.id ?? "",
      groups?.body ?? "",
    ])
  );
  const fonts = fontsOf(file, objects);
  const pages = [...file.matchAll(PAGE)].map(({ groups }) =>
    streamOf(objects.get(groups?.contents ?? ""))
  );
  return {
    images: file.match(IMAGE)?.length ?? 0,
    lines: pages.flatMap((page) => linesOf(page, fonts)),
    pages: pages.length,
    valid: file.startsWith("%PDF-") && file.trimEnd().endsWith("%%EOF"),
  };
}
