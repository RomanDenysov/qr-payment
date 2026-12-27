"use client";

import {
  IconChevronDown,
  IconCopyPlus,
  IconDots,
  IconDownload,
  IconInfoCircle,
  IconPin,
  IconPinnedOff,
  IconSearch,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { friendlyFormatIBAN } from "ibantools";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCustomizerConfig } from "@/features/customizer/store";
import { ChoiceGroup } from "@/features/invoice/components/choice-group";
import {
  invoicePayment,
  invoiceProblems,
  vatBlock,
} from "@/features/invoice/invoice";
import { copyInvoice, openFromHistory } from "@/features/invoice/invoice-draft";
import type { Invoice } from "@/features/invoice/types";
import { toPaymentData } from "@/features/payment/draft";
import { useDraftActions } from "@/features/payment/draft-store";
import type { PaymentFormat } from "@/features/payment/format";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { PaymentRecord } from "@/features/payment/schema";
import {
  useHistoryReady,
  usePaymentActions,
  usePaymentHistory,
} from "@/features/payment/store";
import { Link, useRouter } from "@/i18n/navigation";
import { detectBank } from "@/lib/iban-bank";
import { cn } from "@/lib/utils";
import { pinNote } from "../entry-label";
import { toHistoryCsv } from "../history-csv";

const NOTICE_KEY = "qrPayments.historyNotice";
const FORMATS: PaymentFormat[] = ["bysquare", "spayd", "epc"];

type FormatFilter = PaymentFormat | "all";
type KindFilter = "all" | "qr" | "invoice";

/** What the generator itself would print: nothing missing and no VAT payer. */
function printable(invoice: Invoice): boolean {
  return !vatBlock(invoice) && invoiceProblems(invoice).length === 0;
}

/** Pinned entries first, then the newest. */
function ordered(history: PaymentRecord[]): PaymentRecord[] {
  return [...history].sort((a, b) => {
    if (Boolean(a.name) !== Boolean(b.name)) {
      return a.name ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function matches(entry: PaymentRecord, query: string): boolean {
  if (!query) {
    return true;
  }
  const needle = query.toLowerCase().replace(/\s+/gu, "");
  return [
    entry.recipientName,
    entry.name,
    entry.iban,
    entry.variableSymbol,
    entry.paymentNote,
    entry.invoice?.number,
    entry.invoice?.customer.name,
  ].some((value) => value?.toLowerCase().replace(/\s+/gu, "").includes(needle));
}

/** "14.12." this year, "28.11.2025" before it. */
function useShortDate() {
  const locale = useLocale();
  const thisYear = new Date().getFullYear();
  return (value: string) => {
    const date = new Date(value);
    const sameYear = date.getFullYear() === thisYear;
    if (locale === "en") {
      return new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: sameYear ? undefined : "numeric",
      }).format(date);
    }
    const day = `${date.getDate()}.${date.getMonth() + 1}.`;
    return sameYear ? day : `${day}${date.getFullYear()}`;
  };
}

function useAmount() {
  const locale = useLocale();
  return (entry: PaymentRecord) =>
    entry.amount
      ? new Intl.NumberFormat(locale, {
          currency: entry.currency ?? "EUR",
          currencyDisplay: "code",
          style: "currency",
        }).format(entry.amount)
      : "-";
}

/** The masked IBAN; the full one and the bank on hover, a click copies it. */
function IbanBadge({ iban }: { iban: string }) {
  const t = useTranslations("History.page");
  const compact = iban.replace(/\s+/gu, "");
  const bank = detectBank(compact);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(compact);
      toast.success(t("ibanCopied"));
    } catch (error) {
      console.error("[HistoryTable] Failed to copy IBAN:", error);
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={friendlyFormatIBAN(compact) ?? compact}
            className="bg-muted hover:border-foreground border border-transparent px-1.5 py-0.5 font-mono text-xs whitespace-nowrap"
            onClick={copy}
            type="button"
          />
        }
      >
        {compact.slice(0, 4)} …{compact.slice(-4)}
      </TooltipTrigger>
      <TooltipContent>
        <span className="block font-mono">
          {friendlyFormatIBAN(compact) ?? compact}
        </span>
        <span className="opacity-70">
          {[bank?.name, t("copyHint")].filter(Boolean).join(" · ")}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

/** The format, or the invoice and its number. */
function TypeCell({ entry }: { entry: PaymentRecord }) {
  const t = useTranslations("History.page");
  return (
    <td className="text-muted-foreground hidden py-2 pr-4 whitespace-nowrap md:table-cell">
      {entry.invoice ? (
        <span className="text-foreground">
          {t("invoiceType", { number: entry.invoice.number })}
        </span>
      ) : (
        FORMAT_LABELS[entry.format ?? "bysquare"]
      )}
      {entry.periodicity ? ` · ${t("standingOrder")}` : ""}
    </td>
  );
}

/** Who the entry is for: the payee of a QR, the customer of an invoice. */
function RecipientCell({ entry }: { entry: PaymentRecord }) {
  const t = useTranslations("History.page");
  const note = pinNote(entry);
  return (
    <td className="max-w-56 py-2 pr-4">
      <span className="block truncate font-medium">
        {(entry.invoice ? entry.invoice.customer.name : entry.recipientName) ||
          "-"}
      </span>
      {entry.invoice ? (
        <span className="text-muted-foreground block truncate text-xs md:hidden">
          {t("invoiceType", { number: entry.invoice.number })}
        </span>
      ) : null}
      {note ? (
        <span className="text-muted-foreground block truncate text-xs">
          {note}
        </span>
      ) : null}
    </td>
  );
}

/** Asks before a delete that cannot be undone. */
function ConfirmDelete({
  description,
  onConfirm,
  onOpenChange,
  open,
  title,
}: {
  description: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
}) {
  const t = useTranslations("History");
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            {t("delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
  const { clearHistory, nameEntry, removeFromStorage, unnameEntry } =
    usePaymentActions();
  const { forgetHistory } = useDraftActions();
  const customizer = useCustomizerConfig();
  const router = useRouter();
  const shortDate = useShortDate();
  const amount = useAmount();
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<FormatFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [noticeVisible, setNoticeVisible] = useState(false);

  useEffect(() => {
    setNoticeVisible(window.localStorage.getItem(NOTICE_KEY) !== "dismissed");
  }, []);

  const hasInvoices = history.some((entry) => entry.invoice);
  const rows = ordered(history).filter(
    (entry) =>
      (format === "all" || (entry.format ?? "bysquare") === format) &&
      (kind === "all" || (kind === "invoice") === Boolean(entry.invoice)) &&
      matches(entry, query.trim())
  );
  const visibleSelected = rows.filter((entry) => selected.has(entry.id));
  const allSelected = rows.length > 0 && visibleSelected.length === rows.length;

  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  const remove = (ids: string[]) => {
    for (const id of ids) {
      removeFromStorage(id);
      forgetHistory(id);
    }
    setSelected(new Set());
  };

  const open = (entry: PaymentRecord) => {
    openFromHistory(entry);
    track("history_item_selected", { source: "page" });
    router.push("/");
  };

  const copy = (entry: PaymentRecord) => {
    copyInvoice(entry);
    track("invoice_started", { source: "copy" });
    router.push("/");
  };

  const downloadPdf = async (entry: PaymentRecord) => {
    if (!(entry.invoice && printable(entry.invoice))) {
      return;
    }
    try {
      // Derived again from the invoice, so the QR always pays what it prints.
      const payment = invoicePayment(
        entry.invoice,
        toPaymentData(entry).format
      );
      // The PDF builder and the QR encoders load on the first re-download only.
      const { downloadInvoicePdf } = await import(
        "@/features/invoice/download-invoice"
      );
      const doc = await downloadInvoicePdf(entry.invoice, payment, customizer);
      track("invoice_pdf_downloaded", {
        bilingual: entry.invoice.bilingual,
        customer: entry.invoice.customer.kind,
        format: payment.format,
        items: entry.invoice.items.length,
        language: doc.language,
        source: "history",
      });
    } catch (error) {
      console.error("[HistoryTable] Failed to build the invoice PDF:", error);
      toast.error(t("pdfFailed"));
    }
  };

  const togglePin = (entry: PaymentRecord) => {
    if (entry.name) {
      unnameEntry(entry.id);
      track("history_entry_unpinned");
    } else {
      nameEntry(entry.id, entry.recipientName || entry.iban);
      track("history_entry_pinned");
    }
  };

  const exportCsv = async () => {
    try {
      const csv = await toHistoryCsv(visibleSelected);
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" })
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `qr-platby-historia-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      track("history_exported", { count: visibleSelected.length });
      toast.success(t("exported"));
    } catch (error) {
      console.error("[HistoryTable] Failed to export CSV:", error);
      toast.error(t("exportFailed"));
    }
  };

  let confirmTitle = tHistory("deleteRecordConfirm");
  if (confirming?.kind === "all") {
    confirmTitle = tHistory("clearHistoryConfirm");
  } else if (confirming?.kind === "selected") {
    confirmTitle = t("deleteSelectedConfirm", {
      count: visibleSelected.length,
    });
  }

  const dismissNotice = () => {
    window.localStorage.setItem(NOTICE_KEY, "dismissed");
    setNoticeVisible(false);
  };

  if (!ready) {
    return (
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (history.length === 0) {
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

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-4">
        {noticeVisible ? (
          <div className="bg-card border-l-link flex items-start gap-3 border border-l-4 p-4">
            <IconInfoCircle
              aria-hidden
              className="text-link mt-0.5 size-4 shrink-0"
            />
            <p className="grow text-sm">{t("notice")}</p>
            <button
              aria-label={t("noticeClose")}
              className="text-muted-foreground hover:text-foreground -m-2 flex size-10 shrink-0 items-center justify-center"
              onClick={dismissNotice}
              type="button"
            >
              <IconX className="size-4" />
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <IconSearch
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              aria-label={t("search")}
              className="pl-9"
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("search")}
              type="search"
              value={query}
            />
          </div>
          {hasInvoices ? (
            <ChoiceGroup
              label={t("kindLabel")}
              name="history-kind"
              onChange={setKind}
              options={[
                { label: t("kindAll"), value: "all" },
                { label: t("kindQr"), value: "qr" },
                { label: t("kindInvoice"), value: "invoice" },
              ]}
              value={kind}
            />
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button className="h-10" variant="outline" />}
            >
              {t("formatLabel")}:{" "}
              {format === "all" ? t("formatAll") : FORMAT_LABELS[format]}
              <IconChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                onValueChange={(value) => setFormat(value as FormatFilter)}
                value={format}
              >
                <DropdownMenuRadioItem value="all">
                  {t("formatAll")}
                </DropdownMenuRadioItem>
                {FORMATS.map((value) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {FORMAT_LABELS[value]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="bg-card border">
          {visibleSelected.length > 0 ? (
            <div className="bg-primary text-primary-foreground flex flex-wrap items-center gap-2 px-4 py-2">
              <span className="mr-2 text-sm font-medium">
                {t("selected", { count: visibleSelected.length })}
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
                onClick={() => setConfirming({ kind: "selected" })}
                variant="outline"
              >
                {t("deleteSelected")}
              </Button>
              <button
                className="ml-auto text-sm underline underline-offset-2"
                onClick={() => setSelected(new Set())}
                type="button"
              >
                {t("clearSelection")}
              </button>
            </div>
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
                {rows.map((entry) => {
                  const isSelected = selected.has(entry.id);
                  return (
                    <tr
                      className={cn(
                        "border-b last:border-0",
                        isSelected && "bg-link/5"
                      )}
                      key={entry.id}
                    >
                      <td className="py-2 pl-4">
                        <Checkbox
                          aria-label={t("selectRow", {
                            name: entry.recipientName || entry.iban,
                          })}
                          checked={isSelected}
                          onCheckedChange={(on) => toggle(entry.id, on)}
                        />
                      </td>
                      <td className="py-2">
                        {entry.name ? (
                          <IconPin
                            aria-label={t("pinned")}
                            className="text-link size-4"
                          />
                        ) : null}
                      </td>
                      <td className="text-muted-foreground py-2 pr-4 whitespace-nowrap tabular-nums">
                        {shortDate(entry.createdAt)}
                      </td>
                      <TypeCell entry={entry} />
                      <RecipientCell entry={entry} />
                      <td className="py-2 pr-4">
                        <IbanBadge iban={entry.iban} />
                      </td>
                      <td className="hidden py-2 pr-4 font-mono tabular-nums lg:table-cell">
                        {entry.variableSymbol || "-"}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono whitespace-nowrap tabular-nums">
                        {amount(entry)}
                      </td>
                      <td className="py-2 pr-4">
                        <div className="flex justify-end gap-2">
                          <Button
                            className="h-9"
                            onClick={() => open(entry)}
                            variant="outline"
                          >
                            {t("open")}
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  aria-label={t("more")}
                                  className="size-9 p-0"
                                  variant="outline"
                                />
                              }
                            >
                              <IconDots />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {entry.invoice ? (
                                <>
                                  {printable(entry.invoice) ? (
                                    <DropdownMenuItem
                                      onClick={() => downloadPdf(entry)}
                                    >
                                      <IconDownload />
                                      {t("downloadPdf")}
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuItem onClick={() => copy(entry)}>
                                    <IconCopyPlus />
                                    {t("copyInvoice")}
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                              <DropdownMenuItem
                                onClick={() => togglePin(entry)}
                              >
                                {entry.name ? <IconPinnedOff /> : <IconPin />}
                                {entry.name ? t("unpin") : t("pin")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  setConfirming({ id: entry.id, kind: "entry" })
                                }
                                variant="destructive"
                              >
                                <IconTrash />
                                {tHistory("deleteRecord")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
