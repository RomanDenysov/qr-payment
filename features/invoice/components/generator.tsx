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
import { invoiceProblems, vatBlock } from "@/features/invoice/invoice";
import { PaymentFormCard } from "@/features/payment/components/payment-form-card";
import { QRPreviewCard } from "@/features/payment/components/qr-preview-card";
import type { DraftMode } from "@/features/payment/draft";
import {
  draftStore,
  useDraftActions,
  useDraftMode,
  useDraftReady,
} from "@/features/payment/draft-store";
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

interface TabClip {
  /** Slide to it: only after a switch by the user, never for a resize or a restored draft. */
  animate: boolean;
  mode: DraftMode;
  value: string;
}

/**
 * Where the active tab sits in the row, as a clip-path for the copy of the
 * row drawn in the active style. Null until measured: the server renders the
 * active tab styled by itself, and the copy takes over before the first paint.
 */
function useActiveTabClip(
  row: RefObject<HTMLDivElement | null>,
  mode: DraftMode,
  switched: boolean
): TabClip | null {
  const [clip, setClip] = useState<TabClip | null>(null);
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
      // Sub-pixel boxes: offsetLeft/offsetWidth round and cut the underline.
      const box = element.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      const value = `inset(0 ${box.right - tab.right}px 0 ${tab.left - box.left}px)`;
      setClip((previous) => {
        if (previous?.value === value && previous.mode === mode) {
          return previous;
        }
        return {
          animate: switched && previous !== null && previous.mode !== mode,
          mode,
          value,
        };
      });
    };
    measure();
    // Web fonts and the window change the tabs' widths after the first measure.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const tab of element.querySelectorAll("[data-mode]")) {
      observer.observe(tab);
    }
    return () => observer.disconnect();
  }, [row, mode, switched]);
  return clip;
}

/**
 * Leaving the invoice, also say what it still lacked (the names of the
 * missing parts, never what was typed) and whether VAT rules refused its PDF.
 * That is where an invoice was given up.
 */
function modeChangeEvent(mode: DraftMode) {
  const { invoice } = draftStore.getState().draft;
  if (mode !== "qr" || !invoice) {
    return { mode };
  }
  const missing = invoiceProblems(invoice);
  return {
    invoice_blocked: vatBlock(invoice) ?? "none",
    invoice_missing: missing.length > 0 ? missing.sort().join(",") : "none",
    mode,
  };
}

function ModeSwitch() {
  const mode = useDraftMode();
  const { setMode } = useDraftActions();
  const t = useTranslations("Invoice.modes");
  usePreloadWhenIdle();
  const row = useRef<HTMLDivElement>(null);
  const switched = useSwitched(mode);
  const clip = useActiveTabClip(row, mode, switched);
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
              track("generator_mode_changed", modeChangeEvent(value));
              setMode(value);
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
          // each tab cannot do (Emil Kowalski's clip-path tabs). The underline
          // is one bar across the row, so it stays whole between the tabs.
          <div
            className={cn(
              "bg-background pointer-events-none absolute inset-0 flex gap-6",
              clip.animate &&
                "ease-in-out-cubic transition-[clip-path] duration-[220ms]"
            )}
            inert
            style={{ clipPath: clip.value }}
          >
            {MODES.map((value) => (
              <span
                className={cn(TAB, "text-link border-transparent")}
                key={value}
              >
                {t(value)}
              </span>
            ))}
            <span className="bg-link absolute inset-x-0 bottom-0 h-0.5" />
          </div>
        )}
      </div>
    </fieldset>
  );
}

/**
 * True once the user has changed the mode. Only then do new parts enter with
 * a short rise (`data-mode-enter` in globals.css): a page load, also one that
 * restores an invoice from IndexedDB, shows them at once, and what leaves
 * goes at once. The baseline is the mode when the stored draft has arrived.
 */
function useSwitched(mode: DraftMode): boolean {
  const ready = useDraftReady();
  const [base, setBase] = useState<DraftMode | null>(ready ? mode : null);
  const [switched, setSwitched] = useState(false);
  if (base === null) {
    if (ready) {
      setBase(mode);
    }
  } else if (!switched && mode !== base) {
    setSwitched(true);
  }
  return switched;
}

/** A box-less wrapper, so the grid and the sticky panel see its child directly. */
function ModeEnter({
  children,
  delay,
  mode,
}: {
  children: ReactNode;
  delay: number;
  mode: DraftMode;
}) {
  const switched = useSwitched(mode);
  return (
    <div
      className="contents"
      data-mode-enter={switched || undefined}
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
  const enter = useSwitched(mode) || undefined;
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
    <ModeEnter delay={0} mode={mode}>
      <FormForMode invoice={mode === "invoice"} />
    </ModeEnter>
  );
}

// The phone's fixed bar is portaled out of the panel, so the panel's rise
// neither fades it nor moves it.
export function GeneratorPanel() {
  const mode = useDraftMode();
  return (
    <ModeEnter delay={40} mode={mode}>
      <PanelForMode invoice={mode === "invoice"} />
    </ModeEnter>
  );
}
