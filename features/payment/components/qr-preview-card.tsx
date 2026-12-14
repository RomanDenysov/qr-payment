"use client";

import {
  IconAlertTriangle,
  IconArrowRight,
  IconCopy,
  IconDownload,
  IconShare,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ExportFormatMenu } from "@/features/customizer/components/export-format-menu";
import { useCustomizerConfig } from "@/features/customizer/store";
import { DOWNLOAD_SIZE_PX } from "@/features/customizer/types";
import { useGuardrails } from "@/features/customizer/use-guardrails";
import { OkfakturaQrHint } from "@/features/promo/components/okfaktura-qr-hint";
import { formatAmount, maskIban } from "@/lib/utils";
import type { DeliveryAction, RenderedQr } from "../qr-delivery";
import { recordDelivery } from "../qr-delivery";
import { resizePngDataUrl, resizePngToBlob } from "../resize-qr";
import type { PaymentFormData } from "../schema";
import { useUndoShortcuts } from "../undo";
import type { LiveQr } from "../use-live-qr";
import { useLiveQr } from "../use-live-qr";

const ShareLinkDialog = dynamic(
  () => import("./share-link-dialog").then((m) => m.ShareLinkDialog),
  { loading: () => null }
);

const CustomizerSheet = dynamic(
  () =>
    import("@/features/customizer/components/customizer-sheet").then(
      (m) => m.CustomizerSheet
    ),
  { loading: () => null }
);

function FormatBadges({ payment }: { payment: PaymentFormData }) {
  const format = payment.format ?? "bysquare";

  if (format === "epc") {
    return payment.bic ? (
      <Badge variant="secondary">BIC: {payment.bic}</Badge>
    ) : null;
  }

  return (
    <>
      {payment.variableSymbol ? (
        <Badge variant="secondary">VS: {payment.variableSymbol}</Badge>
      ) : null}
      {payment.specificSymbol ? (
        <Badge variant="secondary">SS: {payment.specificSymbol}</Badge>
      ) : null}
      {payment.constantSymbol ? (
        <Badge variant="secondary">KS: {payment.constantSymbol}</Badge>
      ) : null}
    </>
  );
}

function PaymentDetails({
  paymentDetails,
}: {
  paymentDetails: PaymentFormData;
}) {
  const format = paymentDetails.format ?? "bysquare";

  return (
    <div className="flex flex-wrap justify-center gap-1">
      {format === "epc" && <Badge variant="outline">EPC</Badge>}
      <Badge variant="secondary">{maskIban(paymentDetails.iban)}</Badge>
      {paymentDetails.amount ? (
        <Badge variant="secondary">
          {formatAmount(
            paymentDetails.amount,
            paymentDetails.currency ?? "EUR"
          )}
        </Badge>
      ) : null}
      <FormatBadges payment={paymentDetails} />
    </div>
  );
}

const NUDGE_STORAGE_KEY = "qrCustomizer.nudge.v1";

function QrPlaceholder({
  state,
}: {
  state: Exclude<LiveQr, { status: "valid" }>;
}) {
  const t = useTranslations("QRPreview");
  if (state.status === "invalid") {
    return (
      <div
        className="m-auto flex w-full flex-col items-center gap-2 px-4 text-center"
        role="status"
      >
        <IconAlertTriangle className="text-destructive size-5" />
        <p className="text-sm font-medium">{state.message}</p>
        <p className="text-muted-foreground text-xs">{t("hiddenInvalid")}</p>
      </div>
    );
  }
  let hint = t("waitingIncomplete");
  if (state.missing.length === 2) {
    hint = t("waitingIbanAndName");
  } else if (state.missing[0] === "iban") {
    hint = t("waitingIban");
  } else if (state.missing[0] === "recipientName") {
    hint = t("waitingName");
  }
  return (
    <div className="m-auto flex w-full flex-col items-center gap-1 px-4 text-center">
      <p className="text-muted-foreground text-xs">{hint}</p>
      <p className="text-muted-foreground text-xs">{t("waitingOptional")}</p>
    </div>
  );
}

/** Download, export, link, share and copy. Each sends the QR of the draft as it is at the click. */
function QrActions({
  ensure,
  qr,
}: {
  ensure: () => Promise<RenderedQr | null>;
  qr: RenderedQr;
}) {
  const customizer = useCustomizerConfig();
  const t = useTranslations("QRPreview");
  const [downloadPending, startDownload] = useTransition();
  const [copyPending, startCopy] = useTransition();
  const [sharePending, startShare] = useTransition();

  /** The QR as the draft is right now, so a click right after typing never sends the previous one. */
  const freshQr = async (): Promise<RenderedQr> => {
    const latest = await ensure();
    if (!latest) {
      throw new Error("The payment is not valid anymore");
    }
    return latest;
  };

  const delivered = (action: DeliveryAction, rendered: RenderedQr) =>
    recordDelivery(action, rendered);

  const handleDownload = () => {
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

  const handleCopy = () => {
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

  const handleShare = () => {
    if (!navigator.share) {
      handleCopy();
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
        await navigator.share({
          files: [file],
          title: t("shareTitle"),
        });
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

  return (
    <CardFooter className="divide-border mt-auto grid grid-cols-2 divide-x p-0 sm:flex">
      <div className="divide-border col-span-2 flex divide-x sm:col-span-1 sm:flex-1">
        <Button
          className="h-12 flex-1"
          isPending={downloadPending}
          onClick={handleDownload}
          variant="ghost"
        >
          {downloadPending ? null : <IconDownload />}
          {t("download")}
        </Button>
        <ExportFormatMenu
          className="h-12 w-12"
          config={qr.config}
          filePrefix="qr-payment"
          onExported={(exported) => {
            if (exported) {
              delivered("export", exported);
            }
          }}
          payment={qr.payment}
          resolve={freshQr}
          source="home"
        />
      </div>
      <ShareLinkDialog
        onCopied={() => delivered("link", qr)}
        payment={qr.payment}
        qrDataUrl={qr.dataUrl}
      />
      <Button
        className="h-12 sm:flex-1"
        isPending={sharePending}
        onClick={handleShare}
        variant="ghost"
      >
        {sharePending ? null : <IconShare />}
        {t("share")}
      </Button>
      <Button
        className="h-12 sm:flex-1"
        isPending={copyPending}
        onClick={handleCopy}
        variant="ghost"
      >
        {copyPending ? null : <IconCopy />}
        {t("copy")}
      </Button>
    </CardFooter>
  );
}

export function QRPreviewCard() {
  const { ensure, state } = useLiveQr();
  const qr = state.status === "valid" ? state.qr : null;
  const customizer = useCustomizerConfig();
  const t = useTranslations("QRPreview");
  const tBranding = useTranslations("Branding");
  const locale = useLocale();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(true);
  const designAtRisk = useGuardrails().some((g) => g.severity === "warning");
  useUndoShortcuts();

  // The reveal plays when a code appears, never while it follows typing.
  const [reveal, setReveal] = useState({ count: 0, shown: false });
  if (Boolean(qr) !== reveal.shown) {
    setReveal({
      count: qr ? reveal.count + 1 : reveal.count,
      shown: Boolean(qr),
    });
  }

  useEffect(() => {
    const stored = window.localStorage.getItem(NUDGE_STORAGE_KEY);
    setNudgeDismissed(stored === "dismissed");
  }, []);

  const nudgeVisible = Boolean(qr) && !customizer.logo && !nudgeDismissed;

  const dismissNudge = () => {
    window.localStorage.setItem(NUDGE_STORAGE_KEY, "dismissed");
    setNudgeDismissed(true);
  };

  const handleNudgeOpen = () => {
    dismissNudge();
    setSheetOpen(true);
    track("customizer_nudge_clicked");
  };

  return (
    <Card className="py-0">
      <CardHeader className="h-10 gap-0 border-b px-0">
        <CardTitle className="flex h-full grow items-center gap-2 border-r px-4 py-2">
          <span>{t("title")}</span>
          {nudgeVisible ? (
            <button
              className="motion-safe:fade-in-0 motion-safe:slide-in-from-right-1 border-border bg-background text-foreground hover:bg-accent focus-visible:ring-ring motion-safe:animate-in ml-auto flex h-6 items-center gap-1 border px-2 text-xs font-normal focus-visible:ring-2 focus-visible:outline-none"
              onClick={handleNudgeOpen}
              type="button"
            >
              {tBranding("nudgeAddLogo")}
              <IconArrowRight className="size-3.5" />
            </button>
          ) : null}
        </CardTitle>
        <CardAction>
          {/* Stays mounted while open: an undo in the sheet can hide the QR for a moment. */}
          {qr || sheetOpen ? (
            <CustomizerSheet onOpenChange={setSheetOpen} open={sheetOpen} />
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="flex h-full grow flex-col items-center justify-center py-0 pb-0">
        {qr ? (
          <>
            <div
              className="motion-safe:animate-qr-reveal mb-4 w-full grow"
              key={reveal.count}
            >
              <Image
                alt={t("imageAlt")}
                className="w-full rounded-none"
                height={384}
                src={qr.dataUrl}
                width={384}
              />
            </div>
            <PaymentDetails paymentDetails={qr.payment} />
            {designAtRisk ? (
              <button
                className="text-destructive mt-2 inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
                onClick={() => setSheetOpen(true)}
                type="button"
              >
                <IconAlertTriangle className="size-3.5" />
                {t("designAtRisk")}
              </button>
            ) : (
              <p className="text-muted-foreground mt-2 text-center text-xs">
                {t("liveHint")}
              </p>
            )}
          </>
        ) : null}
        {state.status === "valid" && !qr ? (
          <div aria-hidden className="bg-muted mb-4 aspect-square w-full" />
        ) : null}
        {state.status === "valid" ? null : <QrPlaceholder state={state} />}
      </CardContent>
      {qr ? <QrActions ensure={ensure} qr={qr} /> : null}
      {qr && locale === "sk" && qr.payment.format === "bysquare" ? (
        <OkfakturaQrHint page="contractors" />
      ) : null}
      {qr && locale === "cs" && qr.payment.format === "spayd" ? (
        <OkfakturaQrHint page="czech" />
      ) : null}
    </Card>
  );
}
