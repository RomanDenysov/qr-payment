"use client";

import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconCopy,
  IconDownload,
  IconShare,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { friendlyFormatIBAN } from "ibantools";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ExportFormatMenu } from "@/features/customizer/components/export-format-menu";
import { PresetButtons } from "@/features/customizer/components/preset-buttons";
import { useCustomizerConfig } from "@/features/customizer/store";
import { useGuardrails } from "@/features/customizer/use-guardrails";
import { OkfakturaPanelCard } from "@/features/promo/components/okfaktura-panel-card";
import { Link } from "@/i18n/navigation";
import { detectBank } from "@/lib/iban-bank";
import { cn } from "@/lib/utils";
import type { RenderedQr } from "../qr-delivery";
import type { PaymentFormData } from "../schema";
import { useUndoShortcuts } from "../undo";
import type { LiveQr } from "../use-live-qr";
import { useLiveQr } from "../use-live-qr";
import { MobileQr, useInView } from "./mobile-qr";
import type { QrActionsState } from "./use-qr-actions";
import { useQrActions } from "./use-qr-actions";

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

/** What the code pays, in the words a payer checks: amount, recipient, account, references. */
function PaymentSummary({ payment }: { payment: PaymentFormData }) {
  const locale = useLocale();
  const bank = detectBank(payment.iban);
  const references =
    payment.format === "epc"
      ? [payment.bic ? `BIC ${payment.bic}` : null]
      : [
          payment.variableSymbol ? `VS ${payment.variableSymbol}` : null,
          payment.specificSymbol ? `SS ${payment.specificSymbol}` : null,
          payment.constantSymbol ? `KS ${payment.constantSymbol}` : null,
        ];
  const details = [...references, bank?.name ?? null].filter(Boolean);

  return (
    <div className="flex flex-col gap-1">
      {payment.amount ? (
        <p className="text-[28px] leading-9 font-semibold tabular-nums">
          {new Intl.NumberFormat(locale, {
            currency: payment.currency ?? "EUR",
            style: "currency",
          }).format(payment.amount)}
        </p>
      ) : null}
      {payment.recipientName ? (
        <p className="text-base">{payment.recipientName}</p>
      ) : null}
      <p className="font-mono text-sm">
        {friendlyFormatIBAN(payment.iban) ?? payment.iban}
      </p>
      {details.length > 0 ? (
        <p className="text-muted-foreground text-sm">{details.join(" · ")}</p>
      ) : null}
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
  actions,
  qr,
}: {
  actions: QrActionsState;
  qr: RenderedQr;
}) {
  const t = useTranslations("QRPreview");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex">
        <Button
          className="h-10 flex-1"
          isPending={actions.downloadPending}
          onClick={actions.download}
        >
          {actions.downloadPending ? null : <IconDownload />}
          {t("downloadPng")}
        </Button>
        <ExportFormatMenu
          className="border-l-primary-foreground/20 h-10 w-10"
          config={qr.config}
          filePrefix="qr-payment"
          onExported={(exported) => {
            if (exported) {
              actions.delivered("export", exported);
            }
          }}
          payment={qr.payment}
          resolve={actions.freshQr}
          source="home"
          variant="default"
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button
          className="h-10"
          isPending={actions.copyPending}
          onClick={actions.copy}
          variant="outline"
        >
          {actions.copyPending ? null : <IconCopy />}
          {t("copy")}
        </Button>
        <Button
          className="h-10"
          isPending={actions.sharePending}
          onClick={actions.share}
          variant="outline"
        >
          {actions.sharePending ? null : <IconShare />}
          {t("share")}
        </Button>
        <ShareLinkDialog
          onCopied={() => actions.delivered("link", qr)}
          payment={qr.payment}
          qrDataUrl={qr.dataUrl}
          triggerClassName="h-10"
        />
      </div>
    </div>
  );
}

export function QRPreviewCard() {
  const { ensure, state } = useLiveQr();
  const qr = state.status === "valid" ? state.qr : null;
  const actions = useQrActions(ensure);
  const [card, setCard] = useState<HTMLDivElement | null>(null);
  const cardVisible = useInView(card);
  const customizer = useCustomizerConfig();
  const t = useTranslations("QRPreview");
  const tBranding = useTranslations("Branding");
  const locale = useLocale();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(true);
  const designAtRisk = useGuardrails().some((g) => g.severity === "warning");
  useUndoShortcuts();

  // The reveal plays when a code appears, never while it follows typing, and
  // not for a code already there when the panel mounts (back from the invoice).
  const [reveal, setReveal] = useState(() => ({
    count: 0,
    shown: Boolean(qr),
  }));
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
    <aside
      aria-label={t("panelLabel")}
      className="flex flex-col gap-6 self-start lg:sticky lg:top-20"
    >
      <div className="bg-card flex flex-col gap-4 border p-6" ref={setCard}>
        {qr ? (
          <>
            <div
              className={cn(
                "mx-auto w-full max-w-72",
                reveal.count > 0 && "motion-safe:animate-qr-reveal"
              )}
              key={reveal.count}
            >
              <Image
                alt={t("imageAlt")}
                className="w-full rounded-none"
                height={288}
                src={qr.dataUrl}
                width={288}
              />
            </div>
            <PaymentSummary payment={qr.payment} />
            {designAtRisk ? (
              <button
                className="text-destructive inline-flex items-center gap-1 self-start text-xs underline-offset-2 hover:underline"
                onClick={() => setSheetOpen(true)}
                type="button"
              >
                <IconAlertTriangle className="size-3.5" />
                {t("designAtRisk")}
              </button>
            ) : (
              <p className="text-success flex items-center gap-1 text-xs">
                <IconCheck aria-hidden className="size-3.5" />
                {t("validHint")}
              </p>
            )}
          </>
        ) : null}
        {state.status === "valid" && !qr ? (
          <div
            aria-hidden
            className="bg-muted mx-auto aspect-square w-full max-w-72"
          />
        ) : null}
        {state.status === "valid" ? null : (
          <div className="flex aspect-square w-full items-center">
            <QrPlaceholder state={state} />
          </div>
        )}
      </div>
      {qr ? <QrActions actions={actions} qr={qr} /> : null}
      <MobileQr
        actions={actions}
        hidden={cardVisible}
        onDesign={() => setSheetOpen(true)}
        onShowPanel={() =>
          card?.scrollIntoView({ behavior: "smooth", block: "center" })
        }
        state={state}
      />
      <section
        aria-labelledby="design-title"
        className="mt-2 flex flex-col gap-4 border-t pt-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium" id="design-title">
            {t("design")}
          </h2>
          <Link
            className="text-link hover:text-foreground text-sm underline underline-offset-2"
            href="/studio"
          >
            {t("advancedStudio")}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PresetButtons compact source="home" />
          {/* Stays mounted while open: an undo in the sheet can hide the QR for a moment. */}
          {qr || sheetOpen ? (
            <CustomizerSheet
              onOpenChange={setSheetOpen}
              open={sheetOpen}
              triggerClassName="h-10"
            />
          ) : null}
          {nudgeVisible ? (
            <button
              className="motion-safe:fade-in-0 motion-safe:animate-in border-input text-foreground hover:bg-accent flex h-10 items-center gap-1 border px-3 text-sm"
              onClick={handleNudgeOpen}
              type="button"
            >
              {tBranding("nudgeAddLogo")}
              <IconArrowRight className="size-3.5" />
            </button>
          ) : null}
        </div>
      </section>
      {qr && locale === "sk" && qr.payment.format === "bysquare" ? (
        <OkfakturaPanelCard page="contractors" />
      ) : null}
      {qr && locale === "cs" && qr.payment.format === "spayd" ? (
        <OkfakturaPanelCard page="czech" />
      ) : null}
    </aside>
  );
}
