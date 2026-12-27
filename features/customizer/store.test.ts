import { describe, expect, test } from "bun:test";
import { migrateConfig } from "./store";
import type { CustomizerConfig } from "./types";
import { DEFAULT_CUSTOMIZER_CONFIG } from "./types";

/** A design as an older release stored it: some fields missing or no longer allowed. */
function migrated(change: (config: Record<string, unknown>) => void) {
  const config = structuredClone(DEFAULT_CUSTOMIZER_CONFIG) as CustomizerConfig;
  change(config as unknown as Record<string, unknown>);
  migrateConfig(config);
  return config;
}

describe("migrateConfig", () => {
  test("leaves a complete design as it is", () => {
    const own: CustomizerConfig = {
      ...structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
      centerTextEnabled: false,
      centerTextFont: "serif",
      centerTextPosition: "bottom",
      centerTextSize: "large",
      dotStyle: "dots",
      downloadSize: "print",
      frame: {
        ...DEFAULT_CUSTOMIZER_CONFIG.frame,
        captionBold: true,
        enabled: true,
        font: "mono",
        titleBold: false,
        titleSize: 30,
      },
      logoPosition: "top-left",
    };
    const config = structuredClone(own);
    migrateConfig(config);
    expect(config).toEqual(own);
  });

  test("fills in fields that came later", () => {
    const config = migrated((old) => {
      old.centerTextEnabled = undefined;
      old.downloadSize = undefined;
      old.frame = {
        borderColor: "#ff0000",
        borderWidth: 2,
        caption: "",
        enabled: true,
        textColor: "#00ff00",
        title: "Zaplaťte",
      };
    });
    expect(config.centerTextEnabled).toBe(true);
    expect(config.downloadSize).toBe("standard");
    expect(config.frame).toEqual({
      borderColor: "#ff0000",
      borderWidth: 2,
      caption: "",
      captionBold: false,
      captionSize: 22,
      enabled: true,
      font: "sans",
      textColor: "#00ff00",
      title: "Zaplaťte",
      titleBold: true,
      titleSize: 22,
    });
  });

  test("a design from before frames gets its own copy of the default one", () => {
    const config = migrated((old) => {
      old.frame = undefined;
    });
    expect(config.frame).toEqual(DEFAULT_CUSTOMIZER_CONFIG.frame);
    config.frame.title = "changed";
    expect(DEFAULT_CUSTOMIZER_CONFIG.frame.title).toBe("");
  });

  test("a value no release allows any more goes back to the default", () => {
    // Each of these is a key of a lookup table, so a stale one breaks drawing.
    const config = migrated((old) => {
      old.centerTextFont = "pixel";
      old.centerTextPosition = "middle";
      old.centerTextSize = "huge";
      old.dotStyle = "stars";
      old.downloadSize = "huge";
      old.logoPosition = "middle";
      (old.frame as Record<string, unknown>).font = "pixel";
    });
    expect(config).toEqual(DEFAULT_CUSTOMIZER_CONFIG);
  });
});
