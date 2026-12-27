import { afterEach, describe, expect, test } from "bun:test";
import en from "@/messages/en.json";
import { checkGuardrails, getResolvedMaxLogoSizePct } from "./guardrails";
import { buildPresetConfig, PRESET_IDS } from "./presets";
import type { CustomizerConfig, Fill } from "./types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "./types";

const design = (change: Partial<CustomizerConfig> = {}): CustomizerConfig => ({
  ...structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
  ...change,
});
const solid = (color: string): Fill => ({ color, kind: "solid" });
const gradient = (from: string, to: string): Fill => ({
  from,
  kind: "linear",
  rotation: 45,
  to,
});
const keys = (change: Partial<CustomizerConfig>) =>
  checkGuardrails(design(change)).map(({ key, severity }) => [key, severity]);

describe("colors", () => {
  test("the default design and every preset raise nothing", () => {
    expect(checkGuardrails(design())).toEqual([]);
    for (const id of PRESET_IDS) {
      const preset = buildPresetConfig(id, { caption: "", title: "Pay" });
      expect(checkGuardrails(preset)).toEqual([]);
    }
  });

  test("contrast between 3 and 4.5 is a note, under 3 a warning", () => {
    expect(keys({ fgFill: solid("#777777") })).toEqual([
      ["low_contrast", "info"],
    ]);
    expect(keys({ fgFill: solid("#aaaaaa") })).toEqual([
      ["very_low_contrast", "warning"],
    ]);
  });

  test("a gradient that fades into the background is a warning from either end", () => {
    const warning: ReturnType<typeof keys> = [["very_low_contrast", "warning"]];
    expect(keys({ fgFill: gradient("#ffffff", "#000000") })).toEqual(warning);
    expect(keys({ fgFill: gradient("#000000", "#ffffff") })).toEqual(warning);
    expect(keys({ bgFill: gradient("#ffffff", "#111111") })).toEqual(warning);
  });

  test("a gradient whose ends look the same", () => {
    expect(keys({ fgFill: gradient("#000000", "#0a0a0a") })).toEqual([
      ["weak_gradient_fg", "warning"],
    ]);
    expect(keys({ bgFill: gradient("#ffffff", "#fafafa") })).toEqual([
      ["weak_gradient_bg", "warning"],
    ]);
  });
});

describe("logo size", () => {
  test("a logo allows 25 %, over it is a warning with the numbers", () => {
    const logo = "<svg/>";
    expect(getResolvedMaxLogoSizePct(design({ logo }))).toBe(25);
    expect(keys({ logo, logoSizePct: 25 })).toEqual([]);
    expect(checkGuardrails(design({ logo, logoSizePct: 26 }))).toEqual([
      {
        i18nKey: "Branding.guardrail.logoOversized",
        key: "logo_oversized",
        severity: "warning",
        values: { ecc: "H", max: 25, size: 26 },
      },
    ]);
  });

  test("the size without a logo does not matter", () => {
    expect(keys({ logoSizePct: 90 })).toEqual([]);
  });
});

describe("center text size", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  afterEach(() => {
    if (original) {
      Object.defineProperty(globalThis, "document", original);
    } else {
      Reflect.deleteProperty(globalThis, "document");
    }
  });
  /** A canvas whose every character is 10 px wide. */
  const measureTenPerCharacter = () => {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement: () => ({
          getContext: () => ({
            measureText: (line: string) => ({ width: line.length * 10 }),
          }),
        }),
      },
    });
  };

  test("text wider than 18 % of the 480 px code is a warning", () => {
    measureTenPerCharacter();
    // Medium text adds 15 px on each side: 5 characters are 80 px (16.7 %), 6 are 90 px (18.75 %).
    expect(keys({ centerText: "12345" })).toEqual([]);
    expect(keys({ centerText: "123456" })).toEqual([
      ["text_oversized", "warning"],
    ]);
  });

  test("text that is switched off or blank covers nothing", () => {
    measureTenPerCharacter();
    const centerText = "a very long center text";
    expect(keys({ centerText, centerTextEnabled: false })).toEqual([]);
    expect(keys({ centerText: " ".repeat(30) })).toEqual([]);
  });
});

test("every guardrail has its message", () => {
  const all = [
    ...checkGuardrails(design({ logo: "<svg/>", logoSizePct: 90 })),
    ...checkGuardrails(design({ fgFill: solid("#777777") })),
    ...checkGuardrails(design({ fgFill: solid("#ffffff") })),
    ...checkGuardrails(design({ fgFill: gradient("#000000", "#000000") })),
    ...checkGuardrails(design({ bgFill: gradient("#ffffff", "#ffffff") })),
  ];
  expect(all).toHaveLength(5);
  for (const { i18nKey } of all) {
    const name = i18nKey.replace("Branding.guardrail.", "");
    expect(en.Branding.guardrail).toHaveProperty(name);
  }
});
