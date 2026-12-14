import { IconDeviceDesktop } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AppLogo } from "./app-logo";
import { HistorySheet } from "./history-sheet";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileNav } from "./mobile-nav";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function Header() {
  const t = useTranslations("Nav");

  return (
    <header className="bg-card relative z-40 border-b lg:sticky lg:top-0">
      <div className="flex h-14 items-center justify-between gap-4 px-4 md:px-8">
        <div className="flex h-full items-center gap-8">
          <Link className="transition-opacity hover:opacity-80" href="/">
            <AppLogo />
          </Link>
          <NavLinks />
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <span className="text-link hidden items-center gap-1.5 text-xs lg:flex">
            <IconDeviceDesktop aria-hidden className="size-3.5" />
            {t("privacyNote")}
          </span>
          <HistorySheet />
          <div className="hidden items-center gap-2 md:flex">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
