import { create } from "zustand";
import type { CustomizerConfig, CustomizerTemplate } from "./types";
import { DEFAULT_CUSTOMIZER_CONFIG, DOWNLOAD_SIZES } from "./types";

const MAX_TEMPLATES = 30;

export function migrateConfig(config: CustomizerConfig): void {
  config.centerTextEnabled ??= DEFAULT_CUSTOMIZER_CONFIG.centerTextEnabled;
  if (!DOWNLOAD_SIZES.includes(config.downloadSize)) {
    config.downloadSize = DEFAULT_CUSTOMIZER_CONFIG.downloadSize;
  }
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
  f.font ??= d.font;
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

/** Takes the designs another tab saved. */
export function replaceCustomizer(
  loaded: {
    config: CustomizerConfig;
    templates: CustomizerTemplate[];
  } | null
): void {
  const config = structuredClone(loaded?.config ?? DEFAULT_CUSTOMIZER_CONFIG);
  const templates = structuredClone(loaded?.templates ?? []);
  migrateConfig(config);
  for (const template of templates) {
    migrateConfig(template.config);
  }
  customizerStore.setState({ config, templates });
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
