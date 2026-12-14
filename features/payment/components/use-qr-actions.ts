"use client";

import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { useCustomizerConfig } from "@/features/customizer/store";
import { DOWNLOAD_SIZE_PX } from "@/features/customizer/types";
import type { Invoice } from "@/features/invoice/types";
import type { DeliveryAction, RenderedQr } from "../qr-delivery";
import { recordDelivery } from "../qr-delivery";
import { resizePngDataUrl, resizePngToBlob } from "../resize-qr";

export interface QrActionsState {
  copy: () => void;
  copyPending: boolean;
  delivered: (
    action: DeliveryAction,
    rendered: RenderedQr,
    invoice?: Invoice
  ) => void;
  download: () => void;
  downloadPending: boolean;
  /** The QR as the draft is right now, so a click right after typing never sends the previous one. */
  freshQr: () => Promise<RenderedQr>;
  share: () => void;
  sharePending: boolean;
}

/**
 * Download, copy and share, shared by the QR panel and the phone bar so
 * both show the same pending state.
 */
export function useQrActions(
  ensure: () => Promise<RenderedQr | null>
): QrActionsState {
  const customizer = useCustomizerConfig();
  const t = useTranslations("QRPreview");
  const [downloadPending, startDownload] = useTransition();
  const [copyPending, startCopy] = useTransition();
  const [sharePending, startShare] = useTransition();

  const freshQr = async (): Promise<RenderedQr> => {
    const latest = await ensure();
    if (!latest) {
      throw new Error("The payment is not valid anymore");
    }
    return latest;
  };

  const delivered = (
    action: DeliveryAction,
    rendered: RenderedQr,
    invoice?: Invoice
  ) => recordDelivery(action, rendered, invoice);

  const download = () => {
    const size = customizer.downloadSize;
    const targetPx = DOWNLOAD_SIZE_PX[size];
    startDownload(async () => {
      try {
        const rendered = await freshQr();
        const resized = await resizePngDataUrl(rendered.dataUrl, targetPx);
        const link = document.createElement("a");
        link.href = resized;
        link.download = `qr-payment-${targetPx}-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        delivered("download", rendered);
        track("qr_downloaded", { size, source: "home" });
        toast.success(t("downloaded"));
      } catch (error) {
        console.error("[QRPreviewCard] Failed to download QR image:", error);
        toast.error(t("downloadFailed"));
      }
    });
  };

  const copy = () => {
    const size = customizer.downloadSize;
    const targetPx = DOWNLOAD_SIZE_PX[size];
    startCopy(async () => {
      try {
        const rendered = await freshQr();
        const blob = await resizePngToBlob(rendered.dataUrl, targetPx);
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        delivered("copy", rendered);
        track("qr_copied", { size });
        toast.success(t("copied"));
      } catch (error) {
        console.error("[QRPreviewCard] Failed to copy QR image:", error);
        toast.error(t("copyFailed"));
      }
    });
  };

  const share = () => {
    if (!navigator.share) {
      copy();
      return;
    }
    const size = customizer.downloadSize;
    const targetPx = DOWNLOAD_SIZE_PX[size];
    startShare(async () => {
      try {
        const rendered = await freshQr();
        const blob = await resizePngToBlob(rendered.dataUrl, targetPx);
        const file = new File([blob], `qr-payment-${targetPx}.png`, {
          type: "image/png",
        });
        await navigator.share({ files: [file], title: t("shareTitle") });
        delivered("share", rendered);
        track("qr_shared", { size });
        toast.success(t("shared"));
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          return;
        }
        console.error("[QRPreviewCard] Failed to share QR image:", error);
        toast.error(t("shareFailed"));
      }
    });
  };

  return {
    copy,
    copyPending,
    delivered,
    download,
    downloadPending,
    freshQr,
    share,
    sharePending,
  };
}
