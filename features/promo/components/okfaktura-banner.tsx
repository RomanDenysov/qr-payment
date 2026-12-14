import { IconArrowUpRight } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { OutboundLink } from "@/components/outbound-link";
import { cn } from "@/lib/utils";
import type { OkfakturaPage } from "../okfaktura";
import { okfakturaUrl } from "../okfaktura";

const QUESTIONS: { key: "contractors" | "agencies"; page: OkfakturaPage }[] = [
  { key: "contractors", page: "contractors" },
  { key: "agencies", page: "agencies" },
];

/**
 * Homepage promo for okfaktura, the author's invoicing app: a question per
 * audience (each links to its okfaktura page) and a full-width link to the
 * site. `czech` (the cs page) has no audiences yet and
 * links to the Czech launch sign-up.
 */
export function OkfakturaBanner({
  className,
  czech = false,
}: {
  className?: string;
  czech?: boolean;
}) {
  const t = useTranslations("Okfaktura.banner");

  return (
    <section
      className={cn("bg-card border-l-link border border-l-4", className)}
    >
      <div className="grid gap-8 px-5 py-6 sm:px-8 sm:py-8 md:grid-cols-2 md:gap-10">
        <div>
          <p className="text-muted-foreground text-xs">{t("eyebrow")}</p>
          <h2 className="mt-2 text-xl font-semibold text-balance">
            {t("title")}
          </h2>
          <p className="text-muted-foreground mt-3 text-sm/relaxed">
            {t("description")}
          </p>
        </div>
        {czech ? null : (
          <ul className="space-y-2">
            {QUESTIONS.map(({ key, page }) => (
              <li key={key}>
                <OutboundLink
                  className="group/okf hover:border-foreground hover:bg-muted flex w-full items-start justify-between gap-3 border px-3 py-2.5 transition-colors duration-150 ease-out"
                  event="okfaktura_link_clicked"
                  href={okfakturaUrl(page, "home-banner", key)}
                  placement={`home-banner-${key}`}
                >
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-medium">
                      {t(`questions.${key}.question`)}
                    </span>
                    <span className="text-muted-foreground text-xs/relaxed">
                      {t(`questions.${key}.answer`)}
                    </span>
                  </span>
                  <IconArrowUpRight
                    aria-hidden
                    className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform duration-150 ease-out group-hover/okf:translate-x-0.5 group-hover/okf:-translate-y-0.5"
                  />
                </OutboundLink>
              </li>
            ))}
          </ul>
        )}
      </div>
      <OutboundLink
        className="text-link hover:bg-muted flex h-12 w-full items-center justify-center gap-2 border-t text-sm font-medium transition-colors duration-150 ease-out"
        event="okfaktura_link_clicked"
        href={okfakturaUrl(czech ? "czech" : "home", "home-banner", "cta")}
        placement="home-banner"
      >
        {t("cta")}
        <IconArrowUpRight aria-hidden className="size-4" />
      </OutboundLink>
    </section>
  );
}
