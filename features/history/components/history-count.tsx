"use client";

import { useTranslations } from "next-intl";
import { useHistoryReady, usePaymentHistory } from "@/features/payment/store";

export function HistoryCount() {
  const t = useTranslations("History.page");
  const history = usePaymentHistory();
  const ready = useHistoryReady();
  return (
    <p className="text-muted-foreground min-h-5 text-sm">
      {ready ? t("count", { count: history.length }) : null}
    </p>
  );
}
