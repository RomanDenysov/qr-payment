"use client";

import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  useCustomizerConfig,
  useCustomizerReady,
} from "@/features/customizer/store";
import type { DraftField } from "./draft";
import { useDraft } from "./draft-store";
import { EpcPayloadTooLargeError } from "./epc-payload-error";
import { InvalidIBANError } from "./invalid-iban-error";
import type { RenderedQr } from "./qr-delivery";
import { qrKey, settleDraft } from "./qr-delivery";
import { SpaydPayloadTooLargeError } from "./spayd-payload-error";
import { useDraftStatus } from "./use-draft-status";

/** Typing pause before the QR is drawn again. */
const RENDER_DELAY_MS = 150;
/** How long a QR stays valid before it counts as reached and goes to history. */
const SETTLE_MS = 2000;

export type LiveQr =
  /** The draft lacks a required field and shows no error yet. */
  | { missing: ("iban" | "recipientName")[]; status: "waiting" }
  /** A field error, or the encoder refused the payment. The QR is hidden. */
  | { field?: DraftField; message: string; status: "invalid" }
  /**
   * The draft is valid. `qr` is the latest drawing: briefly the previous
   * payment while the new one renders, null before the first one lands.
   */
  | { qr: RenderedQr | null; status: "valid" };

interface Target {
  draftId: string | null;
  key: string | null;
}

/**
 * A drawing belongs to its payment and its draft: the same payment loaded
 * again is a new draft that needs a drawing of its own.
 */
function isSameTarget(a: Target, b: Target): boolean {
  return a.key === b.key && a.draftId === b.draftId;
}

/**
 * The last drawing, kept only in memory. A panel mounted again (back from
 * the invoice mode) starts from it when it is exactly the payment and design
 * it would draw, so the card does not open empty and jump for a frame.
 */
let lastDrawing: RenderedQr | null = null;

type Renderer = typeof import("@/features/customizer/renderer");
let rendererPromise: Promise<Renderer> | null = null;

/**
 * The renderer and the encoders behind it (bysquare with lzma, SPAYD, EPC)
 * stay out of the page's first load; they are fetched once the page is idle,
 * or by the first drawing if that comes sooner.
 */
function loadRenderer(): Promise<Renderer> {
  rendererPromise ??= import("@/features/customizer/renderer");
  return rendererPromise;
}

function usePreloadRenderer() {
  useEffect(() => {
    const preload = () => {
      loadRenderer().catch(console.error);
    };
    if (!window.requestIdleCallback) {
      const timer = window.setTimeout(preload, 200);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(preload, { timeout: 1500 });
    return () => window.cancelIdleCallback(idle);
  }, []);
}

export interface LiveQrResult {
  /** The QR of the draft as it is now, drawn at once if the last drawing is behind. */
  ensure: () => Promise<RenderedQr | null>;
  state: LiveQr;
}

/**
 * The QR is not stored anywhere: it is drawn from the draft and the design
 * whenever either changes, after a short pause in typing. An invalid draft
 * hides it at once, so a code with wrong data can never be scanned.
 */
export function useLiveQr(): LiveQrResult {
  const draft = useDraft();
  const config = useCustomizerConfig();
  const designReady = useCustomizerReady();
  const { payment, missing, visibleErrors } = useDraftStatus();
  const t = useTranslations("QRPreview");
  const tv = useTranslations("Validation");
  usePreloadRenderer();
  const key = payment && designReady ? qrKey(payment, config) : null;
  const [rendered, setRendered] = useState<RenderedQr | null>(() =>
    lastDrawing && isSameTarget(lastDrawing, { draftId: draft.id, key })
      ? lastDrawing
      : null
  );
  const [failure, setFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);

  const latest = useRef({ config, draftId: draft.id, key, payment });
  latest.current = { config, draftId: draft.id, key, payment };

  const errorMessage = useCallback(
    (error: unknown) => {
      if (error instanceof InvalidIBANError) {
        return tv("ibanInvalid");
      }
      if (
        error instanceof EpcPayloadTooLargeError ||
        error instanceof SpaydPayloadTooLargeError
      ) {
        return t("payloadTooLarge");
      }
      return t("generateFailed");
    },
    [t, tv]
  );

  const draw = useCallback(
    async (target: typeof latest.current): Promise<RenderedQr | null> => {
      if (!(target.payment && target.key)) {
        return null;
      }
      try {
        const { renderCustomizerQR } = await loadRenderer();
        const dataUrl = await renderCustomizerQR(target.payment, target.config);
        const qr: RenderedQr = {
          config: target.config,
          dataUrl,
          draftId: target.draftId,
          key: target.key,
          payment: target.payment,
        };
        lastDrawing = qr;
        if (isSameTarget(latest.current, target)) {
          setRendered(qr);
          setFailure(null);
        }
        return qr;
      } catch (error) {
        console.error("[LiveQr] Failed to render the QR:", error);
        if (isSameTarget(latest.current, target)) {
          setFailure({ key: target.key, message: errorMessage(error) });
        }
        return null;
      }
    },
    [errorMessage]
  );

  // A drawing of an earlier payment may stay up while the next one renders,
  // but only within the same draft and while it stayed valid.
  const shown = rendered?.draftId === draft.id ? rendered : null;
  // Read when the payment changes, not a reason to draw again by itself.
  const renderDelay = useEffectEvent(() =>
    shown === null ? 0 : RENDER_DELAY_MS
  );
  // Keyed on the draft too: a new draft with the same payment (loaded twice)
  // still needs a drawing of its own.
  const draftId = draft.id;
  // A panel mounted again may start from the last drawing of this very target.
  const alreadyDrawn = useEffectEvent(
    () => rendered !== null && isSameTarget(rendered, { draftId, key })
  );
  useEffect(() => {
    if (!key) {
      setRendered(null);
      return;
    }
    if (alreadyDrawn()) {
      return;
    }
    const target = { ...latest.current, draftId };
    const timer = window.setTimeout(() => {
      draw(target);
    }, renderDelay());
    return () => window.clearTimeout(timer);
  }, [key, draftId, draw]);

  const current = rendered && rendered.key === key ? rendered : null;

  // Once the drawing matches the draft and stays so for a moment, the user
  // has reached a working code: count it and keep the payment in history.
  useEffect(() => {
    if (!current?.draftId) {
      return;
    }
    const timer = window.setTimeout(() => settleDraft(current), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [current]);

  const ensure = useCallback(async () => {
    const target = latest.current;
    if (!target.key) {
      return null;
    }
    if (rendered && isSameTarget(rendered, target)) {
      return rendered;
    }
    return await draw(target);
  }, [draw, rendered]);

  const state = ((): LiveQr => {
    const shownField = Object.keys(visibleErrors)[0] as DraftField | undefined;
    if (shownField) {
      return {
        field: shownField,
        message: visibleErrors[shownField] as string,
        status: "invalid",
      };
    }
    if (!payment) {
      return { missing, status: "waiting" };
    }
    if (failure && failure.key === key) {
      return { message: failure.message, status: "invalid" };
    }
    return { qr: shown, status: "valid" };
  })();

  return { ensure, state };
}
