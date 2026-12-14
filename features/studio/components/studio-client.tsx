"use client";

import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconRefresh,
} from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { CustomizerControls } from "@/features/customizer/components/customizer-controls";
import { PresetButtons } from "@/features/customizer/components/preset-buttons";
import { TemplateSelector } from "@/features/customizer/components/template-selector";
import {
  useCustomizerActions,
  useCustomizerConfig,
} from "@/features/customizer/store";
import { useDraft } from "@/features/payment/draft-store";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { PaymentFormData } from "@/features/payment/schema";
import { useUndo, useUndoShortcuts } from "@/features/payment/undo";
import { useDraftStatus } from "@/features/payment/use-draft-status";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { StudioPreview } from "./studio-preview";

/** Shown while the generator holds no payment yet, so the design has something to draw. */
const SAMPLE_PAYMENT: PaymentFormData = {
  amount: 25,
  currency: "EUR",
  format: "bysquare",
  iban: "SK3112000000198742637541",
  // PAY by square requires a payee name.
  recipientName: "Ján Novák",
};

const AMOUNT_FMT = new Intl.NumberFormat("sk-SK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * The studio designs the QR of the same payment the generator edits: it reads
 * the draft and sends the user to the generator to change it. With an empty
 * draft it draws a sample payment, which is never counted or saved.
 */
export function StudioClient() {
  const config = useCustomizerConfig();
  const { reset } = useCustomizerActions();
  const draft = useDraft();
  const { payment: draftPayment } = useDraftStatus();
  const { canRedo, canUndo, redo, undo } = useUndo();
  const t = useTranslations("Studio");
  const tUndo = useTranslations("Undo");
  useUndoShortcuts();

  const { data } = draft;
  const isSample = !(data.iban.trim() || data.recipientName?.trim());
  const paymentData = isSample ? SAMPLE_PAYMENT : draftPayment;
  const shown = isSample ? SAMPLE_PAYMENT : data;
  const iban = shown.iban.replace(/\s/gu, "");
  const summary = [
    FORMAT_LABELS[shown.format],
    iban ? `…${iban.slice(-4)}` : null,
    shown.amount
      ? `${AMOUNT_FMT.format(shown.amount)} ${shown.currency ?? "EUR"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const offCenter =
    config.logoPosition !== "center" || config.centerTextPosition !== "center";

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_360px]">
      <div className="bg-card flex flex-col border">
        <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
          <p className="text-muted-foreground text-xs">{t("undoHint")}</p>
          <div className="flex gap-2">
            <Button
              className="h-9"
              disabled={!canUndo}
              onClick={undo}
              title={tUndo("undoTitle")}
              variant="outline"
            >
              <IconArrowBackUp />
              {tUndo("undo")}
            </Button>
            <Button
              className="h-9"
              disabled={!canRedo}
              onClick={redo}
              title={tUndo("redoTitle")}
              variant="outline"
            >
              <IconArrowForwardUp />
              {tUndo("redo")}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-sm font-semibold">{t("section.payment")}</h2>
            <p
              className={cn(
                "text-muted-foreground truncate font-mono text-sm",
                !paymentData && "text-destructive"
              )}
            >
              {isSample ? `${t("samplePayment")} · ` : null}
              {summary}
            </p>
          </div>
          <Link
            className={cn(buttonVariants({ variant: "outline" }), "h-10")}
            href="/"
          >
            {isSample ? t("enterInGenerator") : t("editInGenerator")}
          </Link>
        </div>
        <div className="border-b p-4">
          <PresetButtons source="studio" />
        </div>
        <CustomizerControls />

        <div className="flex justify-end p-2">
          <Button onClick={reset} size="sm" variant="ghost">
            <IconRefresh />
            {t("reset")}
          </Button>
        </div>
      </div>

      <div className="sticky top-20 flex flex-col gap-3">
        {offCenter ? (
          <Alert>
            <IconAlertTriangle className="size-5" />
            <AlertDescription>{t("offCenterWarning")}</AlertDescription>
          </Alert>
        ) : null}
        <StudioPreview
          config={config}
          draftId={isSample ? null : draft.id}
          payment={paymentData}
        />
        <div className="border-border bg-card border p-4">
          <TemplateSelector />
        </div>
      </div>
    </div>
  );
}
