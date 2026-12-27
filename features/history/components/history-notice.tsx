"use client";

import { IconInfoCircle, IconX } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

const NOTICE_KEY = "qrPayments.historyNotice";

/**
 * Whether the notice is still to be shown. Read while the table loads, so the
 * notice comes with it and does not push it down afterwards.
 */
export function useHistoryNotice() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(window.localStorage.getItem(NOTICE_KEY) !== "dismissed");
  }, []);
  const dismiss = () => {
    window.localStorage.setItem(NOTICE_KEY, "dismissed");
    setVisible(false);
  };
  return { dismiss, visible };
}

/** Says where the history is kept, until it is dismissed. */
export function HistoryNotice({ onDismiss }: { onDismiss: () => void }) {
  const t = useTranslations("History.page");
  return (
    <div className="bg-card border-l-link flex items-start gap-3 border border-l-4 p-4">
      <IconInfoCircle
        aria-hidden
        className="text-link mt-0.5 size-4 shrink-0"
      />
      <p className="grow text-sm">{t("notice")}</p>
      <button
        aria-label={t("noticeClose")}
        className="text-muted-foreground hover:text-foreground -m-2 flex size-10 shrink-0 items-center justify-center"
        onClick={onDismiss}
        type="button"
      >
        <IconX className="size-4" />
      </button>
    </div>
  );
}
