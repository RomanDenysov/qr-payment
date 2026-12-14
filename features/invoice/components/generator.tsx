"use client";

import { IconRefresh } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import type { ComponentType, CSSProperties, ReactNode, RefObject } from "react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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

/** Same weight in both states, so selecting a tab never changes its width. */
const TAB = "border-b-2 pb-3 text-sm font-medium sm:text-base";
const TAB_ACTIVE = "border-link text-link";
const TAB_IDLE =
  "text-muted-foreground border-transparent transition-colors duration-150 ease-out hover:text-foreground";

/**
 * Where the active tab sits in the row, as a clip-path for the copy of the
 * row drawn in the active style. Null until measured: the server renders the
 * active tab styled by itself, and the copy takes over before the first paint.
 */
function useActiveTabClip(
  row: RefObject<HTMLDivElement | null>,
  mode: DraftMode
): string | null {
  const [clip, setClip] = useState<string | null>(null);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const active = element.querySelector<HTMLElement>(
        `[data-mode="${mode}"]`
      );
      if (!active) {
        return;
      }
      const left = active.offsetLeft;
      const right = element.offsetWidth - left - active.offsetWidth;
      setClip(`inset(0 ${right}px 0 ${left}px)`);
    };
    measure();
    // Web fonts and the window change the tabs' widths after the first measure.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const tab of element.querySelectorAll("[data-mode]")) {
      observer.observe(tab);
    }
    return () => observer.disconnect();
  }, [row, mode]);
  return clip;
}

function ModeSwitch() {
  const mode = useDraftMode();
  const { setMode } = useDraftActions();
  const t = useTranslations("Invoice.modes");
  usePreloadWhenIdle();
  const row = useRef<HTMLDivElement>(null);
  const clip = useActiveTabClip(row, mode);
  return (
    <fieldset aria-label={t("label")} className="m-0 border-0 p-0">
      <div className="relative -mb-px flex gap-6" ref={row}>
        {MODES.map((value) => (
          <button
            aria-pressed={mode === value}
            className={cn(
              TAB,
              mode === value && clip === null ? TAB_ACTIVE : TAB_IDLE
            )}
            data-mode={value}
            key={value}
            onClick={() => {
              if (mode === value) {
                return;
              }
              setMode(value);
              track("generator_mode_changed", { mode: value });
            }}
            onFocus={value === "invoice" ? preloadInvoiceParts : undefined}
            onPointerEnter={
              value === "invoice" ? preloadInvoiceParts : undefined
            }
            type="button"
          >
            {t(value)}
          </button>
        ))}
        {clip === null ? null : (
          // The active style slides between the tabs as one piece: text colour
          // and underline move together, which separate colour transitions on
          // each tab cannot do (Emil Kowalski's clip-path tabs).
          <div
            aria-hidden
            className="bg-background ease-in-out-strong pointer-events-none absolute inset-0 flex gap-6 transition-[clip-path] duration-[260ms]"
            style={{ clipPath: clip }}
          >
            {MODES.map((value) => (
              <span className={cn(TAB, TAB_ACTIVE)} key={value}>
                {t(value)}
              </span>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  );
}

/**
 * True once the mode has changed since mount. Only then do new parts enter
 * with a short fade (`data-mode-enter` in globals.css): a page load shows
 * them at once, and what leaves goes at once.
 */
function useSwitched(mode: DraftMode): boolean {
  const [initial] = useState(mode);
  const [switched, setSwitched] = useState(false);
  if (!switched && mode !== initial) {
    setSwitched(true);
  }
  return switched;
}

/** A box-less wrapper, so the grid and the sticky panel see its child directly. */
function ModeEnter({
  children,
  delay,
  mode,
  motion,
}: {
  children: ReactNode;
  delay: number;
  mode: DraftMode;
  motion: "fade" | "rise";
}) {
  const switched = useSwitched(mode);
  return (
    <div
      className="contents"
      data-mode-enter={switched ? motion : undefined}
      key={mode}
      style={{ "--mode-enter-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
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
  const switched = useSwitched(mode);
  const enter = switched ? "text" : undefined;
  return (
    <div className="flex flex-col gap-4">
      <h1
        className="text-[28px] leading-9 font-semibold"
        data-mode-enter={enter}
      >
        <span className="inline-block" key={mode}>
          {invoice ? tInvoice("heading") : t("heading")}
        </span>
      </h1>
      <div className="border-b">
        <ModeSwitch />
      </div>
      <p
        className="text-muted-foreground mt-2 max-w-md sm:min-h-12"
        data-mode-enter={enter}
      >
        <span className="inline-block" key={mode}>
          {invoice ? tInvoice("intro") : t("intro")}
        </span>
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

function FormForMode({ invoice }: { invoice: boolean }) {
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

function PanelForMode({ invoice }: { invoice: boolean }) {
  const { parts } = useInvoiceParts(invoice);
  if (!invoice) {
    return <QRPreviewCard />;
  }
  return parts ? <parts.Panel /> : null;
}

export function GeneratorForm() {
  const mode = useDraftMode();
  return (
    <ModeEnter delay={0} mode={mode} motion="rise">
      <FormForMode invoice={mode === "invoice"} />
    </ModeEnter>
  );
}

// Opacity only: a transform on the panel would hold the phone's fixed bar
// while it plays, and the QR inside must not move (it follows typing).
export function GeneratorPanel() {
  const mode = useDraftMode();
  return (
    <ModeEnter delay={40} mode={mode} motion="fade">
      <PanelForMode invoice={mode === "invoice"} />
    </ModeEnter>
  );
}
