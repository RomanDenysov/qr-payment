import { getContrastRatio, isValidHex } from "./contrast";
import type { CustomizerConfig, Fill } from "./types";

export const ECC_CONTRAST_THRESHOLD = 4.5;

export const SAFE_LOGO_PCT_BY_ECC = {
  H: 25,
  M: 18,
} as const;

export function getMaxLogoSizePct(ecc: "H" | "M"): number {
  return SAFE_LOGO_PCT_BY_ECC[ecc];
}

const fillColors = (fill: Fill): string[] =>
  fill.kind === "solid" ? [fill.color] : [fill.from, fill.to];

/** The weakest contrast anywhere in the code: a gradient is only as readable as its paler end. */
export function getFillContrast(fgFill: Fill, bgFill: Fill): number {
  return Math.min(
    ...fillColors(fgFill).flatMap((fg) =>
      fillColors(bgFill).map((bg) => getContrastRatio(fg, bg))
    )
  );
}

export interface EccContext {
  bgFill: CustomizerConfig["bgFill"];
  centerTextPosition: CustomizerConfig["centerTextPosition"];
  fgFill: CustomizerConfig["fgFill"];
  logo: CustomizerConfig["logo"];
  logoPosition: CustomizerConfig["logoPosition"];
}

// QR codes support L/M/Q/H. We emit only M (default for our payment formats)
// and H (forced when a logo, off-center overlay, low contrast, or invalid
// color demands extra resilience). L and Q are intentionally unused.
export function resolveErrorCorrectionLevel(
  baseEcc: "H" | "M",
  ctx: EccContext
): "H" | "M" {
  if (baseEcc === "H") {
    return "H";
  }

  if (ctx.logo !== null) {
    return "H";
  }

  if (ctx.logoPosition !== "center" || ctx.centerTextPosition !== "center") {
    return "H";
  }

  const colors = [...fillColors(ctx.fgFill), ...fillColors(ctx.bgFill)];
  if (!colors.every(isValidHex)) {
    return "H";
  }
  if (getFillContrast(ctx.fgFill, ctx.bgFill) < ECC_CONTRAST_THRESHOLD) {
    return "H";
  }

  return baseEcc;
}
