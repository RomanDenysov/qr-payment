"use client";

import { IconRefresh } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { PaymentFormCard } from "@/features/payment/components/payment-form-card";
import { QRPreviewCard } from "@/features/payment/components/qr-preview-card";
import type { DraftMode } from "@/features/payment/draft";
import { useDraftActions, useDraftMode } from "@/features/payment/draft-store";
import { cn } from "@/lib/utils";

interface InvoiceParts {
  Form: ComponentType;
  Panel: ComponentType;
}

interface PartsState {
  /** The last load failed; shown only to someone in invoice mode. */
  failed: boolean;
  parts: InvoiceParts | null;
}

/*
 * The invoice form and panel are their own chunks, loaded while the browser
 * is idle or the pointer heads for the switch. Once loaded they render
 * straight away: a lazy component would show an empty column for a moment
 * on the switch, and the content below would jump up and back.
 */
let partsState: PartsState = { failed: false, parts: null };
let invoicePartsLoading: Promise<void> | null = null;
const partsListeners = new Set<() => void>();

function setPartsState(next: PartsState): void {
  partsState = next;
  for (const listener of partsListeners) {
    listener();
  }
}

function loadInvoiceParts(): Promise<void> {
  if (invoicePartsLoading) {
    return invoicePartsLoading;
  }
  if (partsState.failed) {
    setPartsState({ failed: false, parts: null });
  }
  invoicePartsLoading = Promise.all([
    import("./invoice-form"),
    import("./invoice-panel"),
  ]).then(
    ([form, panel]) => {
      setPartsState({
        failed: false,
        parts: { Form: form.InvoiceForm, Panel: panel.InvoicePanel },
      });
    },
    (error: unknown) => {
      invoicePartsLoading = null;
      setPartsState({ failed: true, parts: null });
      throw error;
    }
  );
  return invoicePartsLoading;
}

function preloadInvoiceParts(): void {
  loadInvoiceParts().catch((error: unknown) => {
    console.error("[Invoice] Failed to load the invoice form:", error);
  });
}

function subscribeParts(listener: () => void): () => void {
  partsListeners.add(listener);
  return () => partsListeners.delete(listener);
}

const SERVER_PARTS: PartsState = { failed: false, parts: null };

function useInvoiceParts(wanted: boolean): PartsState {
  const parts = useSyncExternalStore(
    subscribeParts,
    () => partsState,
    () => SERVER_PARTS
  );
  useEffect(() => {
    if (wanted) {
      preloadInvoiceParts();
    }
  }, [wanted]);
  return parts;
}

function usePreloadWhenIdle(): void {
  useEffect(() => {
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(preloadInvoiceParts);
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(preloadInvoiceParts, 3000);
    return () => clearTimeout(id);
  }, []);
}

const MODES: DraftMode[] = ["qr", "invoice"];

function ModeSwitch() {
  const mode = useDraftMode();
  const { setMode } = useDraftActions();
  const t = useTranslations("Invoice.modes");
  usePreloadWhenIdle();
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
          onFocus={value === "invoice" ? preloadInvoiceParts : undefined}
          onPointerEnter={value === "invoice" ? preloadInvoiceParts : undefined}
          type="button"
        >
          {t(value)}
        </button>
      ))}
    </fieldset>
  );
}

/**
 * The page heading and intro, which follow the mode, and the switch between
 * plain QR and QR + invoice. The switch has a row of its own and the intro
 * keeps two lines, so neither moves when the heading's length changes.
 */
export function GeneratorHeading() {
  const mode = useDraftMode();
  const t = useTranslations("PaymentForm");
  const tInvoice = useTranslations("Invoice");
  const invoice = mode === "invoice";
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] leading-9 font-semibold">
        {invoice ? tInvoice("heading") : t("heading")}
      </h1>
      <div className="border-b">
        <ModeSwitch />
      </div>
      <p className="text-muted-foreground mt-2 max-w-md sm:min-h-12">
        {invoice ? tInvoice("intro") : t("intro")}
      </p>
    </div>
  );
}

function InvoiceLoadFailed() {
  const t = useTranslations("Error");
  return (
    <div className="flex min-h-[60vh] flex-col items-start gap-3" role="alert">
      <p className="text-muted-foreground">{t("defaultMessage")}</p>
      <Button onClick={preloadInvoiceParts} variant="outline">
        <IconRefresh />
        {t("retry")}
      </Button>
    </div>
  );
}

export function GeneratorForm() {
  const invoice = useDraftMode() === "invoice";
  const { failed, parts } = useInvoiceParts(invoice);
  if (!invoice) {
    return <PaymentFormCard />;
  }
  if (parts) {
    return <parts.Form />;
  }
  // Holds the column's height while the chunk arrives on a slow network.
  return failed ? (
    <InvoiceLoadFailed />
  ) : (
    <div aria-busy className="min-h-[60vh]" />
  );
}

export function GeneratorPanel() {
  const invoice = useDraftMode() === "invoice";
  const { parts } = useInvoiceParts(invoice);
  if (!invoice) {
    return <QRPreviewCard />;
  }
  return parts ? <parts.Panel /> : null;
}
