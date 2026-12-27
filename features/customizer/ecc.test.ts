import { describe, expect, test } from "bun:test";
import {
  getMaxLogoSizePct,
  resolveErrorCorrectionLevel as resolve,
} from "./ecc";
import type { CustomizerConfig } from "./types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "./types";

const design = (change: Partial<CustomizerConfig> = {}): CustomizerConfig => ({
  ...structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
  ...change,
});
const solid = (color: string) => ({ color, kind: "solid" }) as const;

describe("resolveErrorCorrectionLevel", () => {
  test("a plain design keeps the format's own level", () => {
    expect(resolve("M", design())).toBe("M");
    expect(resolve("H", design())).toBe("H");
  });

  test("center text in the middle needs no more than M", () => {
    expect(resolve("M", design({ centerText: "PAY" }))).toBe("M");
  });

  test("a logo raises it to H", () => {
    expect(resolve("M", design({ logo: "<svg/>" }))).toBe("H");
  });

  test("an overlay off the center raises it to H", () => {
    expect(resolve("M", design({ logoPosition: "bottom-right" }))).toBe("H");
    expect(resolve("M", design({ centerTextPosition: "top" }))).toBe("H");
  });

  test("contrast under 4.5 raises it to H, just above does not", () => {
    // On white, #767676 is 4.54 and #777777 is 4.48.
    expect(resolve("M", design({ fgFill: solid("#767676") }))).toBe("M");
    expect(resolve("M", design({ fgFill: solid("#777777") }))).toBe("H");
  });

  test("a color that is not a hex value raises it to H", () => {
    expect(resolve("M", design({ fgFill: solid("black") }))).toBe("H");
    expect(resolve("M", design({ bgFill: solid("#fff") }))).toBe("H");
  });

  test("a gradient is judged by its weaker end, whichever that is", () => {
    const fade = (from: string, to: string) =>
      design({ fgFill: { from, kind: "linear", rotation: 0, to } });
    expect(resolve("M", fade("#000000", "#0f172a"))).toBe("M");
    expect(resolve("M", fade("#eeeeee", "#000000"))).toBe("H");
    expect(resolve("M", fade("#000000", "#eeeeee"))).toBe("H");
  });
});

test("a logo may cover more of a code with more error correction", () => {
  expect(getMaxLogoSizePct("H")).toBe(25);
  expect(getMaxLogoSizePct("M")).toBe(18);
});
