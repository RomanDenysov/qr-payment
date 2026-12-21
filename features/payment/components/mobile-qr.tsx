"use client";

import {
  IconCheck,
  IconPalette,
  IconQrcodeOff,
  IconQuestionMark,
} from "@tabler/icons-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { DraftField } from "../draft";
import { useDraftActions } from "../draft-store";
import type { PaymentFormData } from "../schema";
import { useDraftStatus } from "../use-draft-status";
import type { LiveQr } from "../use-live-qr";
import type { QrActionsState } from "./use-qr-actions";

/** Where the page keeps room for the phone strip, above the form. */
export const MOBILE_QR_SLOT_ID = "mobile-qr-slot";

/** Whether an element is on screen, or null until the first observation. */
function useInViewState(
  element: Element | null,
  threshold: number
): boolean | null {
  const [inView, setInView] = useState<boolean | null>(null);
  useEffect(() => {
    if (!element) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, threshold]);
  return inView;
}

/** Whether an element is on screen, for hiding the phone copies of the QR panel. */
export function useInView(element: Element | null, threshold = 0.25): boolean {
  return useInViewState(element, threshold) === true;
}

/** Input ids of the form fields; optional fields are `opt-<field>`. */
const FIELD_IDS: Partial<Record<DraftField, string>> = {
  amount: "amount",
  bic: "bic",
  iban: "iban",
  paymentNote: "note",
  recipientName: "recipient",
  variableSymbol: "vs",
};

/** Scrolls to and focuses the first field that one of the selectors finds. */
export function focusField(...selectors: (string | null)[]) {
  // The first selector that matches wins, unlike a selector list, which
  // returns whichever match comes first in the page.
  const field = selectors
    .map((selector) =>
      selector ? document.querySelector<HTMLElement>(selector) : null
    )
    .find(Boolean);
  field?.scrollIntoView({ behavior: "smooth", block: "center" });
  field?.focus({ preventScroll: true });
}

function Headline({ payment }: { payment: PaymentFormData }) {
  const locale = useLocale();
  const amount = payment.amount
    ? new Intl.NumberFormat(locale, {
        currency: payment.currency ?? "EUR",
        style: "currency",
      }).format(payment.amount)
    : null;
  const details = [
    amount ? payment.recipientName : null,
    payment.variableSymbol ? `VS ${payment.variableSymbol}` : null,
  ].filter(Boolean);
  return (
    <>
      <span className="block truncate font-mono text-xl font-semibold tabular-nums">
        {amount ?? payment.recipientName}
      </span>
      {details.length > 0 ? (
        <span className="text-muted-foreground block truncate text-sm">
          {details.join(" · ")}
        </span>
      ) : null}
    </>
  );
}

/** The QR state at the top of the phone screen, so typing shows the code without scrolling. */
function Strip({
  onShowPanel,
  state,
}: {
  onShowPanel: () => void;
  state: LiveQr;
}) {
  const t = useTranslations("QRPreview.mobile");
  const box = "flex size-16 shrink-0 items-center justify-center";

  if (state.status === "valid" && state.qr) {
    const { qr } = state;
    return (
      <button
        aria-label={t("enlarge")}
        className="flex w-full items-center gap-4 text-left"
        onClick={onShowPanel}
        type="button"
      >
        {/* biome-ignore lint/performance/noImgElement: a data URL drawn in the browser */}
        <img
          alt=""
          className="size-16 shrink-0 bg-white"
          height={64}
          src={qr.dataUrl}
          width={64}
        />
        <span className="min-w-0 grow">
          <Headline payment={qr.payment} />
          <span className="text-success mt-0.5 flex items-center gap-1 text-xs">
            <IconCheck aria-hidden className="size-3.5" />
            {t("validTap")}
          </span>
        </span>
      </button>
    );
  }
  if (state.status === "invalid") {
    return (
      <div className="flex items-center gap-4">
        <span className={`${box} bg-muted text-muted-foreground`}>
          <IconQrcodeOff aria-hidden className="size-7" />
        </span>
        <span className="min-w-0">
          <span className="text-destructive block text-base font-semibold">
            {t("hidden")}
          </span>
          <span className="text-muted-foreground line-clamp-2 text-sm">
            {state.message}
          </span>
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-4">
      <span
        className={`${box} text-muted-foreground border border-dashed border-current`}
      >
        <IconQuestionMark aria-hidden className="size-6" />
      </span>
      <span className="min-w-0">
        <span className="block text-base font-semibold">
          {t("waitingTitle")}
        </span>
        <span className="text-muted-foreground block text-sm">
          {t("waitingHint")}
        </span>
      </span>
    </div>
  );
}

/** The one next step: the missing field, the error, or what to do with the code. */
function Bar({
  actions,
  onDesign,
  state,
}: {
  actions: QrActionsState;
  onDesign: () => void;
  state: LiveQr;
}) {
  const t = useTranslations("QRPreview");
  const { errors, visibleErrors } = useDraftStatus();
  const { touch } = useDraftActions();

  if (state.status === "waiting") {
    const name = state.missing[0] === "recipientName";
    return (
      <>
        <p className="text-muted-foreground min-w-0 grow truncate text-sm">
          {name ? t("mobile.needName") : t("mobile.needIban")}
        </p>
        <Button
          className="h-11 px-4"
          onClick={() => focusField(name ? "#recipient" : "#iban")}
          variant="outline"
        >
          {name ? t("mobile.enterName") : t("mobile.enterIban")}
        </Button>
      </>
    );
  }
  if (state.status === "invalid") {
    const count = Object.keys(visibleErrors).length;
    return (
      <>
        <p className="text-destructive min-w-0 grow truncate text-sm">
          {count > 0 ? t("mobile.errors", { count }) : t("mobile.hidden")}
        </p>
        <Button
          className="h-11 px-4"
          onClick={() => {
            // An error the user has not seen yet (a restored draft) shows once
            // its field counts as touched.
            const first = Object.keys(errors)[0] as DraftField | undefined;
            if (first) {
              touch(first);
            }
            focusField(
              '#generator [aria-invalid="true"]',
              first
                ? `#generator #${FIELD_IDS[first] ?? `opt-${first}`}`
                : null,
              "#generator #iban"
            );
          }}
          variant="outline"
        >
          {t("mobile.showError")}
        </Button>
      </>
    );
  }
  return (
    <div className="grid w-full grid-cols-[1fr_1fr_1.4fr] gap-2">
      <Button className="h-11" onClick={onDesign} variant="outline">
        <IconPalette />
        {t("design")}
      </Button>
      <Button
        className="h-11"
        isPending={actions.copyPending}
        onClick={actions.copy}
        variant="outline"
      >
        {t("copy")}
      </Button>
      <Button
        className="h-11"
        isPending={actions.downloadPending}
        onClick={actions.download}
      >
        {t("download")}
      </Button>
    </div>
  );
}

interface Props {
  actions: QrActionsState;
  /** The bar's own next step (the invoice's), in place of the payment's. */
  bar?: ReactNode;
  /** True while the full QR panel is on screen: then neither copy is needed. */
  hidden: boolean;
  onDesign: () => void;
  onShowPanel: () => void;
  state: LiveQr;
  /** Shows the top strip only with a working code, when its hints are not this page's. */
  stripOnlyWhenValid?: boolean;
}

/**
 * On a phone the QR panel sits under the form. A strip at the top shows the
 * code as it changes and a bar at the bottom leads to the one next step;
 * both step aside once the panel itself is on screen.
 */
export function MobileQr({
  actions,
  bar,
  hidden,
  onDesign,
  onShowPanel,
  state,
  stripOnlyWhenValid = false,
}: Props) {
  const t = useTranslations("QRPreview.mobile");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [generator, setGenerator] = useState<HTMLElement | null>(null);
  // The bar belongs to the form: below it, the guides and FAQ get the screen back.
  const formInView = useInViewState(generator, 0);
  const stripWanted = !(stripOnlyWhenValid && state.status !== "valid");
  // Before the first observation the strip's room stays reserved: the page
  // renders the slot with the strip's height, so its arrival shifts nothing.
  const stripIdle = hidden || formInView === false || !stripWanted;

  useEffect(() => {
    setSlot(document.querySelector<HTMLElement>(`#${MOBILE_QR_SLOT_ID}`));
    setGenerator(document.querySelector<HTMLElement>("#generator"));
  }, []);

  useEffect(() => {
    if (!slot) {
      return;
    }
    slot.toggleAttribute("data-idle", stripIdle);
    return () => slot.setAttribute("data-idle", "");
  }, [slot, stripIdle]);

  if (hidden || !formInView) {
    return null;
  }

  return (
    <>
      {slot && stripWanted
        ? createPortal(
            <div className="bg-card border-b px-4 py-3 md:px-8">
              <Strip onShowPanel={onShowPanel} state={state} />
            </div>,
            slot
          )
        : null}
      {/* In body, not in the panel: an animated panel (opacity, transform) would fade or hold a fixed child. */}
      {createPortal(
        <section
          aria-label={t("label")}
          className="bg-card fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          {bar ?? <Bar actions={actions} onDesign={onDesign} state={state} />}
        </section>,
        document.body
      )}
    </>
  );
}
