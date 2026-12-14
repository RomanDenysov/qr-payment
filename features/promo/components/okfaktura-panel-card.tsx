"use client";

import { IconArrowUpRight, IconFileInvoice, IconX } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { OutboundLink } from "@/components/outbound-link";
import type { OkfakturaPage } from "../okfaktura";
import { okfakturaUrl } from "../okfaktura";

const DISMISSED_KEY = "qrPayments.okfakturaCard";

/**
 * Under a valid QR: the moment someone has a payment code and often needs an
 * invoice to put it on. The Slovak copy leads with the e-invoice duty for VAT
 * payers from 1. 1. 2027; its trial and price mirror okfaktura's
 * packages/product (TRIAL.days, INVOICING.planCents), so change them together.
 * The Czech copy signs up for the launch there.
 */
export function OkfakturaPanelCard({ page }: { page: OkfakturaPage }) {
  const t = useTranslations("Okfaktura.panel");
  // Hidden until storage is read, so a dismissed card never flashes in.
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISSED_KEY) === "dismissed");
  }, []);

  if (dismissed) {
    return null;
  }

  const dismiss = () => {
    window.localStorage.setItem(DISMISSED_KEY, "dismissed");
    setDismissed(true);
  };

  return (
    <section
      aria-labelledby="okfaktura-card-title"
      className="bg-card relative flex gap-3 border p-4"
    >
      <span className="bg-link/10 text-link flex size-10 shrink-0 items-center justify-center">
        <IconFileInvoice aria-hidden className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col gap-1 pr-6">
        <p className="text-muted-foreground text-xs">{t("eyebrow")}</p>
        <h2
          className="text-base leading-6 font-semibold text-balance"
          id="okfaktura-card-title"
        >
          {t("title")}
        </h2>
        <p className="text-muted-foreground text-sm">{t("text")}</p>
        <OutboundLink
          className="border-foreground hover:bg-muted mt-2 inline-flex h-10 items-center gap-1.5 self-start border px-3 text-sm font-medium transition-colors duration-150 ease-out"
          event="okfaktura_link_clicked"
          href={okfakturaUrl(page, "qr-preview")}
          placement="qr-preview"
        >
          {t("cta")}
          <IconArrowUpRight aria-hidden className="size-4" />
        </OutboundLink>
        {t("note") ? (
          <p className="text-muted-foreground text-xs">{t("note")}</p>
        ) : null}
      </div>
      <button
        aria-label={t("dismiss")}
        className="text-muted-foreground hover:text-foreground absolute top-1 right-1 flex size-10 items-center justify-center"
        onClick={dismiss}
        type="button"
      >
        <IconX className="size-4" />
      </button>
    </section>
  );
}
