import { describe, expect, test } from "bun:test";
import cs from "@/messages/cs.json";
import en from "@/messages/en.json";
import sk from "@/messages/sk.json";

/** Every message by its path, "Reader.faq.0.question" for one in a list. */
function flatten(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") {
    return [[path, value]];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, inner]) => flatten(inner, path ? `${path}.${key}` : key)
  );
}

const ARGUMENT = /\{\s*(?<name>\w+)\s*(?:\}|,\s*\w+\s*(?:,|\}))/uy;
const BRANCH = /\s*(?:=\d+|\w+)\s*\{/uy;
const TAG = /<(?<name>\w+)>/gu;

/**
 * The arguments of an ICU message, also the ones inside plural and select
 * branches, and its rich-text tags. The text of a branch, "{chyba}", is not
 * an argument. Whether an argument is a plural is left out: English may not
 * need the forms Slovak does.
 */
function placeholders(message: string): string[] {
  const found = new Set<string>();
  // What closes next: a branch's text, or the plural that holds branches.
  const open: ("branch" | "choice")[] = [];
  let index = 0;
  const read = (pattern: RegExp) => {
    pattern.lastIndex = index;
    const match = pattern.exec(message);
    if (match) {
      index = pattern.lastIndex;
    }
    return match;
  };
  while (index < message.length) {
    if (message[index] === "}") {
      open.pop();
      index += 1;
    } else if (open.at(-1) === "choice") {
      if (!read(BRANCH)) {
        throw new Error(`Malformed plural or select: ${message}`);
      }
      open.push("branch");
    } else if (message[index] === "{") {
      const match = read(ARGUMENT);
      if (!match?.groups) {
        throw new Error(`Malformed argument: ${message}`);
      }
      found.add(match.groups.name);
      if (message[index - 1] === ",") {
        open.push("choice");
      }
    } else {
      index += 1;
    }
  }
  if (open.length > 0) {
    throw new Error(`Unclosed brace: ${message}`);
  }
  for (const { groups } of message.matchAll(TAG)) {
    found.add(`<${groups?.name}>`);
  }
  return [...found].sort();
}

describe("placeholders", () => {
  test("arguments, tags and nested arguments, but not the text of a branch", () => {
    expect(placeholders("Row {row} ({iban})")).toEqual(["iban", "row"]);
    expect(placeholders("See <link>the guide</link>.")).toEqual(["<link>"]);
    expect(
      placeholders("{count, plural, one {chyba} other {# from {name}}} {total}")
    ).toEqual(["count", "name", "total"]);
  });
});

const slovak = new Map(flatten(sk));

describe.each([
  ["cs", cs],
  ["en", en],
])("%s messages against the Slovak ones", (_locale, messages) => {
  const translated = new Map(flatten(messages));

  test("the same keys", () => {
    const missing = [...slovak.keys()].filter((key) => !translated.has(key));
    const extra = [...translated.keys()].filter((key) => !slovak.has(key));
    expect({ extra, missing }).toEqual({ extra: [], missing: [] });
  });

  test("the same placeholders", () => {
    const differing = [...slovak]
      .filter(([key]) => translated.has(key))
      .map(([key, message]) => ({
        key,
        sk: placeholders(message),
        translated: placeholders(translated.get(key) ?? ""),
      }))
      .filter((row) => row.sk.join() !== row.translated.join());
    expect(differing).toEqual([]);
  });
});
