import { IconArrowUpRight } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { OutboundLink } from "@/components/outbound-link";
import type { OkfakturaPage } from "../okfaktura";
import { okfakturaUrl } from "../okfaktura";

/**
 * One line under a generated QR code: the moment someone has a payment QR and
 * often needs an invoice to put it on. Shown for PAY by square on sk (Slovak
 * invoices) and for SPAYD on cs (the Czech launch sign-up).
 */
export function OkfakturaQrHint({ page }: { page: OkfakturaPage }) {
  const t = useTranslations("Okfaktura.hint");

  return (
    <OutboundLink
      className="group/okf bg-muted/50 hover:bg-muted focus-visible:ring-ring/50 flex items-center justify-between gap-3 border-t px-4 py-3 transition-colors duration-150 ease-out outline-none focus-visible:ring-1"
      event="okfaktura_link_clicked"
      href={okfakturaUrl(page, "qr-preview")}
      placement="qr-preview"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-foreground text-xs font-medium">
          {t("title")}
        </span>
        <span className="text-muted-foreground text-xs">{t("text")}</span>
      </span>
      <IconArrowUpRight
        aria-hidden
        className="text-muted-foreground size-4 shrink-0 transition-transform duration-150 ease-out group-hover/okf:translate-x-0.5 group-hover/okf:-translate-y-0.5"
      />
    </OutboundLink>
  );
}
