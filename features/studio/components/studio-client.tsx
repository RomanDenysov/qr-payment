"use client";

import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconRefresh,
} from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CustomizerControls } from "@/features/customizer/components/customizer-controls";
import { PresetButtons } from "@/features/customizer/components/preset-buttons";
import { TemplateSelector } from "@/features/customizer/components/template-selector";
import {
  useCustomizerActions,
  useCustomizerConfig,
} from "@/features/customizer/store";
import { useDraft, useDraftActions } from "@/features/payment/draft-store";
import type { PaymentFormData } from "@/features/payment/schema";
import { useUndo, useUndoShortcuts } from "@/features/payment/undo";
import { useDraftStatus } from "@/features/payment/use-draft-status";
import { cn } from "@/lib/utils";
import type { StudioPaymentState } from "./studio-payment-input";
import { StudioPaymentInput } from "./studio-payment-input";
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
 * and writes the draft. With an empty draft it draws a sample payment, which
 * is never counted or saved.
 */
export function StudioClient() {
  const config = useCustomizerConfig();
  const { reset } = useCustomizerActions();
  const draft = useDraft();
  const { chooseFormat, setFields, setIban } = useDraftActions();
  const { payment: draftPayment } = useDraftStatus();
  const { canRedo, canUndo, redo, undo } = useUndo();
  const t = useTranslations("Studio");
  const tUndo = useTranslations("Undo");
  useUndoShortcuts();

  const { data } = draft;
  const isSample = !(data.iban.trim() || data.recipientName?.trim());
  const paymentData = isSample ? SAMPLE_PAYMENT : draftPayment;
  const shown = isSample ? SAMPLE_PAYMENT : data;
  const payment: StudioPaymentState = {
    amount: data.amount,
    currency: data.currency ?? "EUR",
    format: data.format,
    iban: data.iban,
    recipientName: data.recipientName ?? "",
  };
  const handlePaymentChange = (next: StudioPaymentState) => {
    if (next.format !== payment.format) {
      chooseFormat(next.format);
      return;
    }
    if (next.iban !== payment.iban) {
      setIban(next.iban);
      return;
    }
    setFields({
      amount: next.amount,
      currency: next.currency,
      iban: next.iban,
      recipientName: next.recipientName,
    });
  };
  const offCenter =
    config.logoPosition !== "center" || config.centerTextPosition !== "center";

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-3">
        <div className="border-border bg-card border p-4">
          <PresetButtons source="studio" />
        </div>
        <Accordion
          className="flex flex-col gap-3"
          defaultValue={["payment"]}
          multiple
        >
          <AccordionItem
            className="border-border bg-card border not-last:border-b"
            value="payment"
          >
            <AccordionTrigger className="px-4">
              <span className="flex flex-1 items-center justify-between gap-3">
                <span className="text-sm font-medium">
                  {t("section.payment")}
                </span>
                <span
                  className={cn(
                    "text-muted-foreground font-mono text-xs",
                    !paymentData && "text-destructive"
                  )}
                >
                  {isSample ? `${t("samplePayment")} · ` : null}
                  {shown.format.toUpperCase()} · ...
                  {shown.iban.replace(/\s/gu, "").slice(-4)} ·{" "}
                  {AMOUNT_FMT.format(shown.amount)} {shown.currency}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="text-foreground flex flex-col gap-3 px-4">
              <StudioPaymentInput
                onChange={handlePaymentChange}
                showErrors={!isSample}
                value={payment}
              />
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        <CustomizerControls />

        <div className="flex justify-end gap-1">
          <Button
            aria-label={tUndo("undo")}
            disabled={!canUndo}
            onClick={undo}
            size="sm"
            title={tUndo("undoTitle")}
            variant="ghost"
          >
            <IconArrowBackUp />
            {tUndo("undo")}
          </Button>
          <Button
            aria-label={tUndo("redo")}
            disabled={!canRedo}
            onClick={redo}
            size="sm"
            title={tUndo("redoTitle")}
            variant="ghost"
          >
            <IconArrowForwardUp />
            {tUndo("redo")}
          </Button>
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
