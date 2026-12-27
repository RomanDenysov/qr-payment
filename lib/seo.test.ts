import { describe, expect, test } from "bun:test";
import { breadcrumbJsonLd, getAlternates, localePath } from "./seo";

describe("localePath", () => {
  test("Slovak has no prefix, Czech and English do", () => {
    expect(localePath("sk", "/bulk")).toBe("https://qr-platby.com/bulk");
    expect(localePath("cs", "/bulk")).toBe("https://qr-platby.com/cs/bulk");
    expect(localePath("en", "/bulk")).toBe("https://qr-platby.com/en/bulk");
  });

  test("the home page has no trailing slash, written as an empty path or /", () => {
    for (const path of ["", "/"]) {
      expect(localePath("sk", path)).toBe("https://qr-platby.com");
      expect(localePath("cs", path)).toBe("https://qr-platby.com/cs");
    }
  });

  test("a page with its own slug per language", () => {
    expect(localePath("sk", "/historia")).toBe(
      "https://qr-platby.com/historia"
    );
    expect(localePath("cs", "/historia")).toBe(
      "https://qr-platby.com/cs/historie"
    );
    expect(localePath("en", "/citacka-qr-platby")).toBe(
      "https://qr-platby.com/en/payment-qr-code-reader"
    );
    // The folder is named after the English slug, so Slovak differs from it.
    expect(localePath("sk", "/sepa-qr-code-generator")).toBe(
      "https://qr-platby.com/sepa-qr-kod-generator"
    );
  });

  test("a static file is the same in every language", () => {
    expect(localePath("en", "/llms.txt")).toBe(
      "https://qr-platby.com/llms.txt"
    );
  });
});

describe("getAlternates", () => {
  test("the page itself is canonical, every language is listed, Slovak is the default", () => {
    const { canonical, languages } = getAlternates("cs", "/navody");
    expect(canonical).toBe("https://qr-platby.com/cs/navody");
    expect(Object.entries(languages).sort()).toEqual(
      Object.entries({
        cs: "https://qr-platby.com/cs/navody",
        en: "https://qr-platby.com/en/guides",
        sk: "https://qr-platby.com/navody",
        "x-default": "https://qr-platby.com/navody",
      })
    );
  });

  test("without a path it is the home page", () => {
    expect(getAlternates("en").canonical).toBe("https://qr-platby.com/en");
  });
});

test("breadcrumbs lead from the localized home to the localized page", () => {
  const { itemListElement } = breadcrumbJsonLd("en", "Home", {
    name: "History",
    path: "/historia",
  });
  expect(
    itemListElement.map(({ item, name, position }) => [position, name, item])
  ).toEqual([
    [1, "Home", "https://qr-platby.com/en"],
    [2, "History", "https://qr-platby.com/en/history"],
  ]);
});
