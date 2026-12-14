"use client";

import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import type { PresetId } from "../presets";
import { buildPresetConfig, PRESET_IDS, PRESET_SWATCH } from "../presets";
import { useCustomizerActions } from "../store";
import type { Fill } from "../types";

function swatchStyle(fill: Fill): CSSProperties {
  if (fill.kind === "solid") {
    return { backgroundColor: fill.color };
  }
  return {
    background: `linear-gradient(${fill.rotation}deg, ${fill.from}, ${fill.to})`,
  };
}

interface PresetButtonsProps {
  source: "sheet" | "studio";
}

export function PresetButtons({ source }: PresetButtonsProps) {
  const { replace } = useCustomizerActions();
  const t = useTranslations("Branding.presets");

  const handleApply = (id: PresetId) => {
    const config = buildPresetConfig(id, {
      title: t("framedTitle"),
      caption: t("framedCaption"),
    });
    replace(config);
    track("customizer_preset_applied", { preset: id, source });
  };

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-foreground text-sm font-medium">{t("title")}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PRESET_IDS.map((id) => (
          <button
            className="border-border bg-card text-foreground hover:bg-accent focus-visible:ring-ring flex items-center gap-2 border px-3 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
            key={id}
            onClick={() => handleApply(id)}
            type="button"
          >
            <span
              aria-hidden="true"
              className="ring-foreground/20 inline-block size-5 shrink-0 ring-1"
              style={swatchStyle(PRESET_SWATCH[id])}
            />
            <span className="truncate">{t(`names.${id}`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
