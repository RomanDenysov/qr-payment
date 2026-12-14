"use client";

import {
  IconApi,
  IconHelp,
  IconHome,
  IconMenu2,
  IconNotes,
  IconPalette,
  IconScan,
  IconX,
} from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const prevPathname = useRef(pathname);
  const t = useTranslations("Nav");

  if (prevPathname.current !== pathname) {
    prevPathname.current = pathname;
    setOpen(false);
  }

  const close = () => setOpen(false);

  return (
    <div className="md:hidden">
      <Button
        aria-expanded={open}
        aria-label={open ? t("closeMenu") : t("openMenu")}
        onClick={() => setOpen((prev) => !prev)}
        size="icon-sm"
        variant="ghost"
      >
        {open ? <IconX className="size-5" /> : <IconMenu2 className="size-5" />}
      </Button>

      <div
        className="absolute inset-x-0 top-full z-50 grid transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden">
          <nav className="bg-card flex flex-col gap-2 border-b p-4">
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/"
              onClick={close}
            >
              <IconHome />
              {t("home")}
            </Link>
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/bulk"
              onClick={close}
            >
              <IconNotes />
              {t("bulk")}
            </Link>
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/studio"
              onClick={close}
            >
              <IconPalette />
              {t("studio")}
            </Link>
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/citacka-qr-platby"
              onClick={close}
            >
              <IconScan />
              {t("reader")}
            </Link>
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/docs"
              onClick={close}
            >
              <IconApi />
              {t("apiDocs")}
            </Link>
            <Link
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "justify-start text-sm"
              )}
              href="/navody"
              onClick={close}
            >
              <IconHelp />
              {t("guides")}
            </Link>

            <div className="flex items-center justify-end gap-2">
              <LocaleSwitcher />
              <ThemeToggle />
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
