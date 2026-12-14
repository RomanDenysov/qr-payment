"use client";

import {
  IconAlertTriangle,
  IconCircleCheck,
  IconDownload,
  IconLoader2,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { CurrencyCode } from "bysquare/pay";
import { electronicFormatIBAN, isValidIBAN } from "ibantools";
import { useTranslations } from "next-intl";
import { useDeferredValue, useEffect, useState } from "react";
import { toast } from "sonner";
import { PageSpinner } from "@/components/page-spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ExportFormatMenu } from "@/features/customizer/components/export-format-menu";
import { renderCustomizerQR } from "@/features/customizer/renderer";
import { validateScannability } from "@/features/customizer/scannability";
import type { CustomizerConfig } from "@/features/customizer/types";
import { DOWNLOAD_SIZE_PX } from "@/features/customizer/types";
import type { DeliveryAction } from "@/features/payment/qr-delivery";
import { qrKey, recordDelivery } from "@/features/payment/qr-delivery";
import { buildQrPayload } from "@/features/payment/qr-payload";
import { resizePngDataUrl } from "@/features/payment/resize-qr";
import type { PaymentFormData } from "@/features/payment/schema";

interface Props {
  config: CustomizerConfig;
  /** The draft the payment comes from, or null for the sample payment. */
  draftId: string | null;
  payment: PaymentFormData | null;
}

interface Drawing {
  key: string;
  url: string;
}

type ScanState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok" }
  | { status: "at-risk"; reason: "decode_failed" | "payload_mismatch" };

function buildExpectedPayload(data: PaymentFormData): string | null {
  const cleanIban = electronicFormatIBAN(data.iban);
  if (!(cleanIban && isValidIBAN(cleanIban))) {
    return null;
  }
  const currency =
    data.currency === "CZK" ? CurrencyCode.CZK : CurrencyCode.EUR;
  const { payload } = buildQrPayload(data, cleanIban, currency);
  return payload;
}

async function runRenderAndScan(
  payment: PaymentFormData,
  config: CustomizerConfig
): Promise<{ url: string; scan: ScanState }> {
  const url = await renderCustomizerQR(payment, config);
  const expected = buildExpectedPayload(payment);
  if (!expected) {
    return { url, scan: { status: "idle" } };
  }
  const result = await validateScannability(url, expected);
  const scan: ScanState = result.ok
    ? { status: "ok" }
    : { status: "at-risk", reason: result.reason };
  return { url, scan };
}

export function StudioPreview({ config, draftId, payment }: Props) {
  const deferredConfig = useDeferredValue(config);
  const deferredPayment = useDeferredValue(payment);
  const t = useTranslations("Studio");
  const tQr = useTranslations("QRPreview");
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const dataUrl = drawing?.url ?? null;
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanState>({ status: "idle" });

  useEffect(() => {
    if (!deferredPayment) {
      setDrawing(null);
      setError(null);
      setScan({ status: "idle" });
      return;
    }

    let cancelled = false;
    setScan({ status: "checking" });

    runRenderAndScan(deferredPayment, deferredConfig)
      .then(({ url, scan: nextScan }) => {
        if (cancelled) {
          return;
        }
        setDrawing({ key: qrKey(deferredPayment, deferredConfig), url });
        setError(null);
        setScan(nextScan);
      })
      .catch((err) => {
        if (cancelled) {
          return;
        }
        setDrawing(null);
        setError(err instanceof Error ? err.message : "render error");
        setScan({ status: "idle" });
      });

    return () => {
      cancelled = true;
    };
  }, [deferredConfig, deferredPayment]);

  /**
   * Counts the payment and design as they are now and saves the payment to
   * history, unless it is the sample.
   */
  const delivered = (action: DeliveryAction, url: string) => {
    if (!(draftId && payment)) {
      return;
    }
    recordDelivery(action, {
      config,
      dataUrl: url,
      draftId,
      key: qrKey(payment, config),
      payment,
    });
  };

  const handleDownload = async () => {
    if (!payment) {
      return;
    }
    const size = config.downloadSize;
    const targetPx = DOWNLOAD_SIZE_PX[size];
    try {
      // The preview can lag a keystroke or still show the sample: download
      // the payment and design as they are now.
      const url =
        drawing?.key === qrKey(payment, config)
          ? drawing.url
          : await renderCustomizerQR(payment, config);
      const resized = await resizePngDataUrl(url, targetPx);
      const link = document.createElement("a");
      link.href = resized;
      link.download = `qr-studio-${targetPx}-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      delivered("download", url);
      track("qr_downloaded", { size, source: "studio" });
      toast.success(t("downloaded"));
    } catch (err) {
      console.error("[StudioPreview] Failed to download QR image:", err);
      toast.error(tQr("downloadFailed"));
    }
  };

  return (
    <div className="border-border bg-card flex flex-col border">
      <div className="flex h-10 items-center justify-between gap-0 border-b">
        <div className="flex h-full grow items-center gap-2 border-r px-4">
          {/* Heading and badge together overflow the 360 px column, so the badge takes the heading's place once there is a QR. */}
          <h2
            className={
              scan.status === "idle" ? "text-sm font-medium" : "sr-only"
            }
          >
            {t("preview")}
          </h2>
          <ScanBadge state={scan} />
        </div>
        <Button
          className="h-10"
          disabled={!(dataUrl && payment)}
          onClick={handleDownload}
          variant="ghost"
        >
          <IconDownload />
          {t("downloadPng")}
        </Button>
        <ExportFormatMenu
          className="h-10 w-10 border-l"
          config={config}
          disabled={!dataUrl}
          filePrefix="qr-studio"
          onExported={() => delivered("export", "")}
          payment={payment}
          source="studio"
        />
      </div>

      <div className="border-border bg-muted m-4 flex aspect-square w-auto items-center justify-center border">
        {dataUrl ? (
          // biome-ignore lint/performance/noImgElement: data URI from in-memory canvas
          // biome-ignore lint/correctness/useImageSize: size set via className
          <img
            alt={t("preview")}
            className="h-full w-full object-contain"
            src={dataUrl}
          />
        ) : null}
        {!dataUrl && payment && (
          <PageSpinner cellClassName="size-3" className="min-h-0" />
        )}
        {!(dataUrl || payment) && (
          <span className="text-muted-foreground text-xs">
            {t("previewEmpty")}
          </span>
        )}
      </div>

      {error ? (
        <Alert className="mx-4 mb-4 w-auto">
          <IconAlertTriangle className="size-5" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

function ScanBadge({ state }: { state: ScanState }) {
  const t = useTranslations("Studio.scanBadge");

  if (state.status === "idle") {
    return null;
  }

  if (state.status === "checking") {
    return (
      <span
        className="border-border bg-muted text-muted-foreground inline-flex items-center gap-1 border px-1.5 py-0.5 text-xs"
        title={t("checking")}
      >
        <IconLoader2 className="size-3 animate-spin" />
        {t("checking")}
      </span>
    );
  }

  if (state.status === "ok") {
    return (
      <span
        className="inline-flex items-center gap-1 border border-emerald-600/30 bg-emerald-600/10 px-1.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-400"
        title={t("tooltipOk")}
      >
        <IconCircleCheck className="size-3" />
        {t("ok")}
      </span>
    );
  }

  const tooltip =
    state.reason === "decode_failed"
      ? t("tooltipDecodeFailed")
      : t("tooltipMismatch");
  return (
    <span
      className="border-destructive/30 bg-destructive/10 text-destructive inline-flex items-center gap-1 border px-1.5 py-0.5 text-xs"
      title={tooltip}
    >
      <IconAlertTriangle className="size-3" />
      {t("atRisk")}
    </span>
  );
}
