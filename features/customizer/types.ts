import type {
  CenterTextFont,
  CenterTextSize,
  DotStyle,
} from "@/features/payment/qr-generator";

export type {
  CenterTextFont,
  CenterTextSize,
  DotStyle,
} from "@/features/payment/qr-generator";

export const DOT_STYLES: DotStyle[] = [
  "square",
  "rounded",
  "dots",
  "classy-rounded",
];

export const CENTER_TEXT_SIZES: CenterTextSize[] = ["small", "medium", "large"];

/** Fonts of the center text and of the frame. */
export const TEXT_FONTS: (CenterTextFont & FrameTextFont)[] = [
  "mono",
  "sans",
  "serif",
];

export type OverlayPosition =
  | "top-left"
  | "top"
  | "top-right"
  | "left"
  | "center"
  | "right"
  | "bottom-left"
  | "bottom"
  | "bottom-right";

export const OVERLAY_POSITIONS: OverlayPosition[] = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
];

export const OVERLAY_POSITION_I18N_KEYS: Record<OverlayPosition, string> = {
  "top-left": "topLeft",
  top: "top",
  "top-right": "topRight",
  left: "left",
  center: "center",
  right: "right",
  "bottom-left": "bottomLeft",
  bottom: "bottom",
  "bottom-right": "bottomRight",
};

export const OVERLAY_POSITION_SHORT: Record<OverlayPosition, string> = {
  "top-left": "TL",
  top: "T",
  "top-right": "TR",
  left: "L",
  center: "·",
  right: "R",
  "bottom-left": "BL",
  bottom: "B",
  "bottom-right": "BR",
};

export interface SolidFill {
  color: string;
  kind: "solid";
}

export interface GradientFill {
  from: string;
  kind: "linear" | "radial";
  rotation: number;
  to: string;
}

export type Fill = SolidFill | GradientFill;

export type FrameTextFont = "sans" | "serif" | "mono";

export type DownloadSize = "small" | "standard" | "document" | "print";

export const DOWNLOAD_SIZE_PX: Record<DownloadSize, number> = {
  small: 128,
  standard: 256,
  document: 512,
  print: 1024,
};

export const DOWNLOAD_SIZES: DownloadSize[] = [
  "small",
  "standard",
  "document",
  "print",
];

export interface FrameConfig {
  borderColor: string;
  borderWidth: number;
  caption: string;
  captionBold: boolean;
  captionSize: number;
  enabled: boolean;
  font: FrameTextFont;
  textColor: string;
  title: string;
  titleBold: boolean;
  titleSize: number;
}

export interface CustomizerConfig {
  bgFill: Fill;

  centerText: string;
  centerTextBold: boolean;
  centerTextEnabled: boolean;
  centerTextFont: CenterTextFont;
  centerTextPosition: OverlayPosition;
  centerTextSize: CenterTextSize;
  dotStyle: DotStyle;

  downloadSize: DownloadSize;
  fgFill: Fill;

  frame: FrameConfig;

  logo: string | null;
  logoPosition: OverlayPosition;
  logoSizePct: number;
}

export interface CustomizerTemplate {
  config: CustomizerConfig;
  id: string;
  name: string;
}

export const DEFAULT_CUSTOMIZER_CONFIG: Readonly<CustomizerConfig> = {
  fgFill: { kind: "solid", color: "#000000" },
  bgFill: { kind: "solid", color: "#ffffff" },
  dotStyle: "square",
  centerText: "",
  centerTextEnabled: true,
  centerTextSize: "medium",
  centerTextFont: "mono",
  centerTextBold: true,
  centerTextPosition: "center",
  logo: null,
  logoSizePct: 22,
  logoPosition: "center",
  frame: {
    enabled: false,
    borderColor: "#000000",
    borderWidth: 4,
    title: "",
    caption: "",
    textColor: "#000000",
    titleSize: 22,
    captionSize: 22,
    titleBold: true,
    captionBold: false,
    font: "sans",
  },
  downloadSize: "standard",
};

export type ContrastFn = (a: string, b: string) => number;

export function fillPrimaryColor(fill: Fill): string {
  return fill.kind === "solid" ? fill.color : fill.from;
}
