/// <reference types="bun" />

import { expect, test } from "bun:test";
import { sanitizeForEpc, stripDiacritics } from "./sanitize";

test("writes diacritics in ASCII", () => {
  expect(sanitizeForEpc("Žltý kôň, Ľuboš Ďurica")).toBe(
    "Zlty kon, Lubos Durica"
  );
  expect(sanitizeForEpc("Müller Straße Österreich")).toBe(
    "Mueller Strasse Oesterreich"
  );
  // The same umlaut written as a letter and a combining mark.
  expect(sanitizeForEpc("Mu\u0308ller")).toBe("Mueller");
});

test("keeps letters that have no accent to strip", () => {
  expect(sanitizeForEpc("Łukasz Đorđe Søren Æsir")).toBe(
    "Lukasz Dorde Soren Aesir"
  );
});

test("plain punctuation, one line, single spaces", () => {
  expect(sanitizeForEpc("„Faktúra“ – 5 €")).toBe('"Faktura" - 5 EUR');
  expect(sanitizeForEpc("  a\nb\tc\u00a0d ")).toBe("a b c d");
});

test("removes what has no Latin form", () => {
  expect(sanitizeForEpc("Иван")).toBe("");
  expect(sanitizeForEpc("Café 🎉 bar")).toBe("Cafe bar");
});

test("stripDiacritics leaves other scripts alone", () => {
  expect(stripDiacritics("Příliš Иван")).toBe("Prilis Иван");
});
