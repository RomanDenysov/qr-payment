"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";
import { renderCustomizerQR } from "@/features/customizer/renderer";
import {
  useCustomizerConfig,
  useCustomizerReady,
} from "@/features/customizer/store";
import { InvalidIBANError } from "./qr-generator";
import { useCurrentPayment, useNeedsQr, usePaymentActions } from "./store";

/**
 * Saved payments are stored without their image, so a payment restored after
 * a reload or picked from history is rendered again with the current design.
 */
export function useRestoreQr(): void {
  const current = useCurrentPayment();
  const needsQr = useNeedsQr();
  const config = useCustomizerConfig();
  const designReady = useCustomizerReady();
  const { setCurrentQr, skipQrRestore } = usePaymentActions();
  const t = useTranslations("QRPreview");

  useEffect(() => {
    if (!(needsQr && current && designReady)) {
      return;
    }
    let cancelled = false;
    renderCustomizerQR(current, config)
      .then((qrDataUrl) => {
        if (!cancelled) {
          setCurrentQr(current.id, qrDataUrl);
        }
      })
      .catch((error: unknown) => {
        console.error("[Payment] Failed to render a saved QR:", error);
        if (!cancelled) {
          skipQrRestore(current.id);
          toast.error(
            error instanceof InvalidIBANError
              ? error.message
              : t("regenerateFailed")
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [needsQr, current, config, designReady, setCurrentQr, skipQrRestore, t]);
}
