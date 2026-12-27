import { create } from "zustand";
import type { CustomizerConfig, CustomizerTemplate } from "./types";
import {
  CENTER_TEXT_SIZES,
  DEFAULT_CUSTOMIZER_CONFIG,
  DOT_STYLES,
  DOWNLOAD_SIZES,
  OVERLAY_POSITIONS,
  TEXT_FONTS,
} from "./types";

const MAX_TEMPLATES = 30;

/** The stored value while it is still one of the allowed ones, else the default. */
function allowed<T>(value: T, values: readonly T[], fallback: T): T {
  return values.includes(value) ? value : fallback;
}

export function migrateConfig(config: CustomizerConfig): void {
  const base = DEFAULT_CUSTOMIZER_CONFIG;
  config.centerTextEnabled ??= base.centerTextEnabled;
  config.centerTextFont = allowed(
    config.centerTextFont,
    TEXT_FONTS,
    base.centerTextFont
  );
  config.centerTextPosition = allowed(
    config.centerTextPosition,
    OVERLAY_POSITIONS,
    base.centerTextPosition
  );
  config.centerTextSize = allowed(
    config.centerTextSize,
    CENTER_TEXT_SIZES,
    base.centerTextSize
  );
  config.dotStyle = allowed(config.dotStyle, DOT_STYLES, base.dotStyle);
  config.downloadSize = allowed(
    config.downloadSize,
    DOWNLOAD_SIZES,
    base.downloadSize
  );
  config.logoPosition = allowed(
    config.logoPosition,
    OVERLAY_POSITIONS,
    base.logoPosition
  );
  if (!config.frame) {
    config.frame = structuredClone(DEFAULT_CUSTOMIZER_CONFIG.frame);
    return;
  }
  const f = config.frame;
  const d = DEFAULT_CUSTOMIZER_CONFIG.frame;
  f.titleSize ??= d.titleSize;
  f.captionSize ??= d.captionSize;
  f.titleBold ??= d.titleBold;
  f.captionBold ??= d.captionBold;
  f.font = allowed(f.font, TEXT_FONTS, d.font);
}

interface CustomizerState {
  actions: {
    update: (partial: Partial<CustomizerConfig>) => void;
    replace: (config: CustomizerConfig) => void;
    reset: () => void;
    saveTemplate: (name: string) => boolean;
    loadTemplate: (id: string) => boolean;
    deleteTemplate: (id: string) => void;
    renameTemplate: (id: string, name: string) => void;
  };
  config: CustomizerConfig;
  /** The saved design has been loaded (or there is none), so rendering now uses the right one. */
  ready: boolean;
  templates: CustomizerTemplate[];
}

export const customizerStore = create<CustomizerState>()((set, get) => ({
  config: structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
  ready: false,
  templates: [],
  actions: {
    update: (partial) =>
      set((state) => ({ config: { ...state.config, ...partial } })),
    replace: (config) => set({ config }),
    reset: () => set({ config: structuredClone(DEFAULT_CUSTOMIZER_CONFIG) }),
    saveTemplate: (name) => {
      const { config, templates } = get();
      try {
        const template: CustomizerTemplate = {
          id: crypto.randomUUID(),
          name,
          config: structuredClone(config),
        };
        set({
          templates: [template, ...templates].slice(0, MAX_TEMPLATES),
        });
        return true;
      } catch (error) {
        console.error("[CustomizerStore] Failed to save template:", error);
        return false;
      }
    },
    loadTemplate: (id) => {
      const template = get().templates.find((t) => t.id === id);
      if (!template) {
        return false;
      }
      try {
        set({ config: structuredClone(template.config) });
        return true;
      } catch (error) {
        console.error("[CustomizerStore] Failed to load template:", error);
        return false;
      }
    },
    deleteTemplate: (id) =>
      set((state) => ({
        templates: state.templates.filter((t) => t.id !== id),
      })),
    renameTemplate: (id, name) =>
      set((state) => ({
        templates: state.templates.map((t) =>
          t.id === id ? { ...t, name } : t
        ),
      })),
  },
}));

const initialConfig = customizerStore.getState().config;

/**
 * Takes what IndexedDB holds and fills in fields older designs lack. A design
 * changed before it answered is kept; templates from both are merged. Returns
 * whether such a change exists.
 */
export function hydrateCustomizer(
  loaded: {
    config: CustomizerConfig;
    templates: CustomizerTemplate[];
  } | null
): boolean {
  const state = customizerStore.getState();
  const dirty = state.config !== initialConfig || state.templates.length > 0;
  if (!loaded) {
    return dirty;
  }
  const config =
    state.config === initialConfig
      ? structuredClone(loaded.config)
      : state.config;
  const known = new Set(state.templates.map((template) => template.id));
  const templates = [
    ...state.templates,
    ...structuredClone(
      loaded.templates.filter((template) => !known.has(template.id))
    ),
  ].slice(0, MAX_TEMPLATES);
  migrateConfig(config);
  for (const template of templates) {
    migrateConfig(template.config);
  }
  customizerStore.setState({ config, templates });
  return dirty;
}

/** The design as JSON with keys sorted: one read back from IndexedDB has its keys in another order. */
export function canonicalConfig(value: CustomizerConfig): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => a.localeCompare(b))
        )
      : inner
  );
}

export function sameConfig(a: CustomizerConfig, b: CustomizerConfig): boolean {
  return canonicalConfig(a) === canonicalConfig(b);
}

let replacing = false;

/** The design is being set from what another tab saved, not by the user here: undo takes it as the new baseline. */
export function isReplacingFromStorage(): boolean {
  return replacing;
}

/** Takes the designs another tab saved. The design in use stays the same object when it did not change. */
export function replaceCustomizer(
  loaded: {
    config: CustomizerConfig;
    templates: CustomizerTemplate[];
  } | null
): void {
  const state = customizerStore.getState();
  const loadedConfig = structuredClone(
    loaded?.config ?? DEFAULT_CUSTOMIZER_CONFIG
  );
  migrateConfig(loadedConfig);
  const config = sameConfig(loadedConfig, state.config)
    ? state.config
    : loadedConfig;
  const templates = structuredClone(loaded?.templates ?? []);
  for (const template of templates) {
    migrateConfig(template.config);
  }
  replacing = true;
  try {
    customizerStore.setState({ config, templates });
  } finally {
    replacing = false;
  }
}

if (typeof window !== "undefined") {
  import("@/features/storage/persistence")
    .then(({ persistDesigns }) =>
      persistDesigns({
        hydrate: hydrateCustomizer,
        replace: replaceCustomizer,
        snapshot: () => {
          const { config, templates } = customizerStore.getState();
          return { config, templates };
        },
        subscribe: (save) =>
          customizerStore.subscribe((state, prev) => {
            if (
              state.config !== prev.config ||
              state.templates !== prev.templates
            ) {
              save({ config: state.config, templates: state.templates });
            }
          }),
      })
    )
    .catch((error: unknown) => {
      console.error("[CustomizerStore] Persistence did not start:", error);
    })
    .finally(() => customizerStore.setState({ ready: true }));
}

export const useCustomizerConfig = () => customizerStore((s) => s.config);
export const useCustomizerTemplates = () => customizerStore((s) => s.templates);
export const useCustomizerActions = () => customizerStore((s) => s.actions);
export const useCustomizerReady = () => customizerStore((s) => s.ready);
export { MAX_TEMPLATES };
