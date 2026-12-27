"use client";

import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { PaymentRecord } from "@/features/payment/schema";
import { toHistoryCsv } from "../history-csv";

/** What can be done with the selected entries: CSV export or deletion. */
export function SelectionBar({
  entries,
  onClear,
  onDelete,
}: {
  entries: PaymentRecord[];
  onClear: () => void;
  /** Asks first; the table deletes. */
  onDelete: () => void;
}) {
  const t = useTranslations("History.page");

  const exportCsv = async () => {
    try {
      const csv = await toHistoryCsv(entries);
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" })
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `qr-platby-historia-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      track("history_exported", { count: entries.length });
      toast.success(t("exported"));
    } catch (error) {
      console.error("[HistoryTable] Failed to export CSV:", error);
      toast.error(t("exportFailed"));
    }
  };

  return (
    <div className="bg-primary text-primary-foreground flex flex-wrap items-center gap-2 px-4 py-2">
      <span className="mr-2 text-sm font-medium">
        {t("selected", { count: entries.length })}
      </span>
      <Button
        className="border-primary-foreground/40 h-9 bg-transparent text-inherit"
        onClick={exportCsv}
        variant="outline"
      >
        {t("exportCsv")}
      </Button>
      <Button
        className="border-primary-foreground/40 h-9 bg-transparent text-inherit"
        onClick={() => onDelete()}
        variant="outline"
      >
        {t("deleteSelected")}
      </Button>
      <button
        className="ml-auto text-sm underline underline-offset-2"
        onClick={() => onClear()}
        type="button"
      >
        {t("clearSelection")}
      </button>
    </div>
  );
}
