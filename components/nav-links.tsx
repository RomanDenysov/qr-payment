"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", key: "generator" },
  { href: "/bulk", key: "bulkShort" },
  { href: "/studio", key: "studio" },
  { href: "/citacka-qr-platby", key: "reader" },
  { href: "/docs", key: "apiDocs" },
] as const;

/** The tools, with the current one underlined. */
export function NavLinks() {
  const t = useTranslations("Nav");
  const pathname = usePathname();

  return (
    <nav aria-label={t("mainNav")} className="hidden h-full gap-6 md:flex">
      {ITEMS.map(({ href, key }) => {
        const current = pathname === href;
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={cn(
              "text-muted-foreground hover:text-foreground flex items-center transition-colors duration-150",
              current &&
                "text-foreground font-medium shadow-[inset_0_-2px_0_var(--foreground)]"
            )}
            href={href}
            key={href}
          >
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
