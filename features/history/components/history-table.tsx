"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDraftActions } from "@/features/payment/draft-store";
import {
  useHistoryReady,
  usePaymentActions,
  usePaymentHistory,
} from "@/features/payment/store";
import { Link } from "@/i18n/navigation";
import type { HistoryFilter } from "../history-list";
import { filterHistory, withSelected } from "../history-list";
import { ConfirmDelete } from "./confirm-delete";
import { HistoryFilters } from "./history-filters";
import { HistoryNotice, useHistoryNotice } from "./history-notice";
import { HistoryRow } from "./history-row";
import { SelectionBar } from "./selection-bar";

function HistoryEmpty() {
  const t = useTranslations("History.page");
  return (
    <div className="bg-card flex flex-col items-start gap-3 border p-6">
      <p className="text-base font-semibold">{t("emptyTitle")}</p>
      <p className="text-muted-foreground max-w-prose text-sm">
        {t("emptyText")}
      </p>
      <Link
        className="bg-primary text-primary-foreground inline-flex h-10 items-center px-4 text-sm font-medium"
        href="/"
      >
        {t("emptyCta")}
      </Link>
    </div>
  );
}

type Confirming =
  { kind: "all" } | { kind: "entry"; id: string } | { kind: "selected" } | null;

/**
 * Every saved payment in one table: search, a format filter, selection
 * for CSV export or deletion, and a pin that keeps an entry on top.
 */
export function HistoryTable() {
  const t = useTranslations("History.page");
  const tHistory = useTranslations("History");
  const history = usePaymentHistory();
  const ready = useHistoryReady();
  const { clearHistory, removeFromStorage } = usePaymentActions();
  const { forgetHistory } = useDraftActions();
  const notice = useHistoryNotice();
  const [filter, setFilter] = useState<HistoryFilter>({
    format: "all",
    kind: "all",
    query: "",
  });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<Confirming>(null);

  const rows = filterHistory(history, filter);
  const visibleSelected = rows.filter((entry) => selected.has(entry.id));
  const allSelected = rows.length > 0 && visibleSelected.length === rows.length;

  const remove = (ids: string[]) => {
    for (const id of ids) {
      removeFromStorage(id);
      forgetHistory(id);
    }
    setSelected(new Set());
  };

  let confirmTitle = tHistory("deleteRecordConfirm");
  if (confirming?.kind === "all") {
    confirmTitle = tHistory("clearHistoryConfirm");
  } else if (confirming?.kind === "selected") {
    confirmTitle = t("deleteSelectedConfirm", {
      count: visibleSelected.length,
    });
  }

  if (!ready) {
    return (
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (history.length === 0) {
    return <HistoryEmpty />;
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-4">
        {notice.visible ? <HistoryNotice onDismiss={notice.dismiss} /> : null}

        <HistoryFilters
          filter={filter}
          hasInvoices={history.some((entry) => entry.invoice)}
          onChange={setFilter}
        />

        <div className="bg-card border">
          {visibleSelected.length > 0 ? (
            <SelectionBar
              entries={visibleSelected}
              onClear={() => setSelected(new Set())}
              onDelete={() => setConfirming({ kind: "selected" })}
            />
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs">
                  <th className="w-10 py-3 pl-4">
                    <Checkbox
                      aria-label={t("selectAll")}
                      checked={allSelected}
                      indeterminate={visibleSelected.length > 0 && !allSelected}
                      onCheckedChange={(on) =>
                        setSelected(
                          on
                            ? new Set(rows.map((entry) => entry.id))
                            : new Set()
                        )
                      }
                    />
                  </th>
                  <th className="w-6 py-3">
                    <span className="sr-only">{t("pinned")}</span>
                  </th>
                  <th className="py-3 pr-4 font-normal">{t("colDate")}</th>
                  <th className="hidden py-3 pr-4 font-normal md:table-cell">
                    {t("colType")}
                  </th>
                  <th className="py-3 pr-4 font-normal">{t("colRecipient")}</th>
                  <th className="py-3 pr-4 font-normal">{t("colIban")}</th>
                  <th className="hidden py-3 pr-4 font-normal lg:table-cell">
                    {t("colVs")}
                  </th>
                  <th className="py-3 pr-4 text-right font-normal">
                    {t("colAmount")}
                  </th>
                  <th className="py-3 pr-4">
                    <span className="sr-only">{tHistory("actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <HistoryRow
                    entry={entry}
                    key={entry.id}
                    onDelete={() =>
                      setConfirming({ id: entry.id, kind: "entry" })
                    }
                    onSelect={(on) =>
                      setSelected(withSelected(selected, entry.id, on))
                    }
                    selected={selected.has(entry.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">{t("noMatch")}</p>
          ) : null}
          <div className="text-muted-foreground border-t px-4 py-3 text-xs">
            {t("shown", { shown: rows.length, total: history.length })}
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="text-muted-foreground max-w-prose text-xs">
            {t("note")}
          </p>
          <button
            className="text-destructive text-sm underline underline-offset-2"
            onClick={() => setConfirming({ kind: "all" })}
            type="button"
          >
            {t("clearAll")}
          </button>
        </div>
      </div>

      <ConfirmDelete
        description={
          confirming?.kind === "all"
            ? tHistory("clearHistoryDescription")
            : tHistory("deleteRecordDescription")
        }
        onConfirm={() => {
          if (confirming?.kind === "all") {
            clearHistory();
            forgetHistory();
            setSelected(new Set());
          } else if (confirming?.kind === "entry") {
            remove([confirming.id]);
          } else if (confirming?.kind === "selected") {
            remove(visibleSelected.map((entry) => entry.id));
          }
          setConfirming(null);
        }}
        onOpenChange={(next) => {
          if (!next) {
            setConfirming(null);
          }
        }}
        open={confirming !== null}
        title={confirmTitle}
      />
    </TooltipProvider>
  );
}
