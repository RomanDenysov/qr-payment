"use client";

import { track } from "@vercel/analytics";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { PaymentFormCard } from "@/features/payment/components/payment-form-card";
import { QRPreviewCard } from "@/features/payment/components/qr-preview-card";
import type { DraftMode } from "@/features/payment/draft";
import { useDraftActions, useDraftMode } from "@/features/payment/draft-store";
import { cn } from "@/lib/utils";

// Loaded once someone opens the invoice: plain QR visitors never download it.
const InvoiceForm = dynamic(
  () => import("./invoice-form").then((m) => m.InvoiceForm),
  { loading: () => null }
);
const InvoicePanel = dynamic(
  () => import("./invoice-panel").then((m) => m.InvoicePanel),
  { loading: () => null }
);

const MODES: DraftMode[] = ["qr", "invoice"];

function ModeSwitch() {
  const mode = useDraftMode();
  const { setMode } = useDraftActions();
  const t = useTranslations("Invoice.modes");
  return (
    <fieldset aria-label={t("label")} className="m-0 flex gap-6 border-0 p-0">
      {MODES.map((value) => (
        <button
          aria-pressed={mode === value}
          className={cn(
            "-mb-px border-b-2 pb-3 text-sm transition-colors duration-150 ease-out sm:text-base",
            mode === value
              ? "border-link text-link font-semibold"
              : "text-muted-foreground hover:text-foreground border-transparent"
          )}
          key={value}
          onClick={() => {
            if (mode === value) {
              return;
            }
            setMode(value);
            track("generator_mode_changed", { mode: value });
          }}
          type="button"
        >
          {t(value)}
        </button>
      ))}
    </fieldset>
  );
}

/** The page heading and intro, which follow the mode, and the switch between plain QR and QR + invoice. */
export function GeneratorHeading() {
  const mode = useDraftMode();
  const t = useTranslations("PaymentForm");
  const tInvoice = useTranslations("Invoice");
  const invoice = mode === "invoice";
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b">
        <h1 className="pb-3 text-[28px] leading-9 font-semibold">
          {invoice ? tInvoice("heading") : t("heading")}
        </h1>
        <ModeSwitch />
      </div>
      <p className="text-muted-foreground max-w-sm">
        {invoice ? tInvoice("intro") : t("intro")}
      </p>
    </>
  );
}

export function GeneratorForm() {
  return useDraftMode() === "invoice" ? <InvoiceForm /> : <PaymentFormCard />;
}

export function GeneratorPanel() {
  return useDraftMode() === "invoice" ? <InvoicePanel /> : <QRPreviewCard />;
}
