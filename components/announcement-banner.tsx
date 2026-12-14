"use client";

import { IconX } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

const ANNOUNCEMENT_ID = "optional-fields-payee-name";
const STORAGE_PREFIX = "announcement-dismissed-";

export function AnnouncementBanner() {
  const [visible, setVisible] = useState(false);
  const t = useTranslations("Announcement");

  useEffect(() => {
    try {
      if (localStorage.getItem(`${STORAGE_PREFIX}${ANNOUNCEMENT_ID}`)) {
        return;
      }
    } catch {
      // localStorage unavailable (private browsing) - show banner anyway
    }
    setVisible(true);
  }, []);

  if (!visible) {
    return null;
  }

  const handleDismiss = () => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${ANNOUNCEMENT_ID}`, "1");
    } catch {
      // localStorage unavailable - dismiss visually anyway
    }
    track("announcement_dismissed", { id: ANNOUNCEMENT_ID });
    setVisible(false);
  };

  const handleChangelogClick = () => {
    track("announcement_changelog_clicked", { id: ANNOUNCEMENT_ID });
  };

  return (
    <div className="motion-safe:fade-in-0 motion-safe:animate-in bg-card mt-4 border px-4 py-2 duration-200 ease-out">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {t("message")}{" "}
          <Link
            className="text-link hover:text-foreground whitespace-nowrap underline underline-offset-2"
            href="/changelog"
            onClick={handleChangelogClick}
          >
            {t("readMore")} →
          </Link>
        </p>
        <button
          aria-label={t("close")}
          className="text-muted-foreground hover:text-foreground -m-2 flex size-10 shrink-0 items-center justify-center transition-colors"
          onClick={handleDismiss}
          type="button"
        >
          <IconX className="size-4" />
        </button>
      </div>
    </div>
  );
}
