"use client";

import { useEffect } from "react";
import { create } from "zustand";
import {
  customizerStore,
  isReplacingFromStorage,
} from "@/features/customizer/store";
import type { CustomizerConfig } from "@/features/customizer/types";
import type { AttachedInvoice, Draft } from "./draft";
import { changedFields } from "./draft";
import { draftStore } from "./draft-store";

/** One undo step: the payment and the design together, as the user saw them. */
interface Snapshot {
  config: CustomizerConfig;
  draft: Draft;
}

const LIMIT = 100;
/**
 * Changes to the same field or design setting closer together than this are
 * one step, so undo takes back a typed word or a whole slider drag, not a
 * single character or pixel.
 */
const MERGE_MS = 1000;

export const undoStore = create<{ future: Snapshot[]; past: Snapshot[] }>(
  () => ({
    future: [],
    past: [],
  })
);

let current: Snapshot | null = null;
let lastKey = "";
let lastAt = 0;
let silent = false;
let started = false;

function ready(): boolean {
  return draftStore.getState().ready && customizerStore.getState().ready;
}

function record(next: Snapshot, key: string): void {
  const previous = current;
  current = next;
  // Loading saved data, and changes made through `withoutUndo`, only move
  // the baseline.
  if (silent || !previous || !ready()) {
    return;
  }
  const now = Date.now();
  const merge = key === lastKey && now - lastAt < MERGE_MS;
  lastKey = key;
  lastAt = now;
  if (merge) {
    return;
  }
  undoStore.setState((state) => ({
    future: [],
    past: [...state.past, previous].slice(-LIMIT),
  }));
}

function changedInvoiceKeys(
  previous: AttachedInvoice | undefined,
  next: AttachedInvoice | undefined
): string[] {
  if (previous === next) {
    return [];
  }
  if (!(previous && next)) {
    return ["invoice"];
  }
  return (Object.keys(next) as (keyof AttachedInvoice)[])
    .filter((key) => previous[key] !== next[key])
    .map((key) => `invoice.${key}`);
}

/** What the user changed: payment fields, the mode, parts of the invoice. Empty when only the history link moved. */
function changedDraftKeys(previous: Draft, next: Draft): string[] {
  const keys: string[] = changedFields(previous.data, next.data);
  if ((previous.mode ?? "qr") !== (next.mode ?? "qr")) {
    keys.push("mode");
  }
  return [...keys, ...changedInvoiceKeys(previous.invoice, next.invoice)];
}

function changedDesignKeys(
  previous: CustomizerConfig,
  next: CustomizerConfig
): string[] {
  return (Object.keys(next) as (keyof CustomizerConfig)[])
    .filter((key) => previous[key] !== next[key])
    .sort();
}

/** Starts recording. Done on load in the browser; tests call it themselves. */
export function startUndo(): void {
  if (started) {
    return;
  }
  started = true;
  current = {
    config: customizerStore.getState().config,
    draft: draftStore.getState().draft,
  };
  draftStore.subscribe((state, prev) => {
    if (state.draft === prev.draft) {
      return;
    }
    const sameDraft = state.draft.id === prev.draft.id;
    const fields = changedDraftKeys(prev.draft, state.draft);
    if (sameDraft && fields.length === 0) {
      // Only the history link changed: not a step of its own.
      current = {
        config: customizerStore.getState().config,
        draft: state.draft,
      };
      return;
    }
    record(
      { config: customizerStore.getState().config, draft: state.draft },
      sameDraft ? `draft:${fields.join(",")}` : `load:${state.draft.id}`
    );
  });
  customizerStore.subscribe((state, prev) => {
    if (state.config === prev.config) {
      return;
    }
    if (isReplacingFromStorage()) {
      // Another tab changed the design. Undo here must not bring the old one
      // back, so every step keeps the new design and undoes only the payment.
      const rebase = (step: Snapshot) => ({ ...step, config: state.config });
      current = current && rebase(current);
      // A step that only changed the design is now no step at all.
      const differs = (step: Snapshot, next: Snapshot | null | undefined) =>
        !next ||
        step.draft.id !== next.draft.id ||
        changedDraftKeys(step.draft, next.draft).length > 0;
      const distinct = (steps: Snapshot[]) =>
        steps
          .map(rebase)
          .filter((step, index, all) =>
            differs(step, all[index + 1] ?? current)
          );
      undoStore.setState(({ future, past }) => ({
        future: distinct(future),
        past: distinct(past),
      }));
      return;
    }
    record(
      { config: state.config, draft: draftStore.getState().draft },
      `design:${changedDesignKeys(prev.config, state.config).join(",")}`
    );
  });
}

function apply(target: Snapshot): void {
  const live = current;
  if (!live) {
    return;
  }
  silent = true;
  try {
    const sameDraft = target.draft.id === live.draft.id;
    if (!sameDraft || changedDraftKeys(live.draft, target.draft).length > 0) {
      // What was saved to history since stays as it is now, so the next save
      // updates the same entry instead of leaving a stray copy.
      const saved = sameDraft ? live.draft : target.draft;
      draftStore.getState().actions.restore({
        ...target.draft,
        historyId: saved.historyId,
        reachedValid: saved.reachedValid,
        savedFingerprint: saved.savedFingerprint,
      });
    }
    if (target.config !== live.config) {
      customizerStore.getState().actions.replace(target.config);
    }
  } finally {
    silent = false;
  }
  lastKey = "";
}

export function undo(): void {
  const { past, future } = undoStore.getState();
  const target = past.at(-1);
  if (!(target && current)) {
    return;
  }
  undoStore.setState({ future: [...future, current], past: past.slice(0, -1) });
  apply(target);
}

export function redo(): void {
  const { past, future } = undoStore.getState();
  const target = future.at(-1);
  if (!(target && current)) {
    return;
  }
  undoStore.setState({ future: future.slice(0, -1), past: [...past, current] });
  apply(target);
}

/** Runs a change that is not a step of its own, such as a format asked for in the URL. */
export function withoutUndo(change: () => void): void {
  silent = true;
  try {
    change();
  } finally {
    silent = false;
  }
}

if (typeof window !== "undefined") {
  startUndo();
}

export function useUndo() {
  const canUndo = undoStore((state) => state.past.length > 0);
  const canRedo = undoStore((state) => state.future.length > 0);
  return { canRedo, canUndo, redo, undo };
}

const TEXT_INPUT_TYPES = new Set([
  "date",
  "email",
  "number",
  "password",
  "search",
  "tel",
  "text",
  "url",
]);

/** Inside a text field Ctrl+Z belongs to the browser, which undoes typing there. */
function isTextEditing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) {
    return true;
  }
  return (
    target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)
  );
}

/** Ctrl+Z / Cmd+Z, Ctrl+Shift+Z / Cmd+Shift+Z and Ctrl+Y while the page has focus. */
export function useUndoShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      if (isTextEditing(event.target)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if (key === "y" && !event.shiftKey) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
