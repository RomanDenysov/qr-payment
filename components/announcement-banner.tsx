"use client";

import { IconX } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { ANNOUNCEMENT_ID, ANNOUNCEMENT_STORAGE_KEY } from "./announcement";

/**
 * Rendered on the server, so it takes its place before the first paint. A
 * banner dismissed earlier is hidden by the script in the layout's <head>
 * (ANNOUNCEMENT_SCRIPT), never added after hydration: that pushed every page
 * down (layout shift).
 */
export function AnnouncementBanner() {
  const [dismissed, setDismissed] = useState(false);
  const t = useTranslations("Announcement");

  if (dismissed) {
    return null;
  }

  const handleDismiss = () => {
    try {
      localStorage.setItem(ANNOUNCEMENT_STORAGE_KEY, "1");
    } catch {
      // localStorage unavailable - dismiss visually anyway
    }
    track("announcement_dismissed", { id: ANNOUNCEMENT_ID });
    setDismissed(true);
  };

  const handleChangelogClick = () => {
    track("announcement_changelog_clicked", { id: ANNOUNCEMENT_ID });
  };

  return (
    <div className="bg-card mt-4 border px-4 py-2" data-announcement>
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
