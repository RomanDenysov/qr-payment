import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import events from "./analytics-events.json";
import { features } from "./features.json";

const ROOT = path.join(import.meta.dir, "..");

/** The listed files that are not in the repository; a source may name several. */
function missingFiles(name: string, source: string): string[] {
  return source
    .split(",")
    .map((file) => file.trim())
    .filter((file) => !existsSync(path.join(ROOT, file)))
    .map((file) => `${name}: ${file}`);
}

test("every feature names a source that exists", () => {
  expect(features.length).toBeGreaterThan(0);
  expect(
    features.flatMap(({ name, source }) => missingFiles(name, source))
  ).toEqual([]);
});

test("every analytics event names a source that exists", () => {
  const all = Object.values(events).flatMap((group) =>
    Object.entries(group as Record<string, { source: string }>)
  );
  expect(all.length).toBeGreaterThan(0);
  expect(
    all.flatMap(([name, { source }]) => missingFiles(name, source))
  ).toEqual([]);
});
