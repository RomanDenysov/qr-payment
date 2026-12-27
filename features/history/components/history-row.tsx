"use client";

import {
  IconCopyPlus,
  IconDots,
  IconDownload,
  IconPin,
  IconPinnedOff,
  IconTrash,
} from "@tabler/icons-react";
import { friendlyFormatIBAN } from "ibantools";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { PaymentRecord } from "@/features/payment/schema";
import { detectBank } from "@/lib/iban-bank";
import { cn } from "@/lib/utils";
import { pinNote } from "../entry-label";
import { printable } from "../history-list";
import { useEntryActions } from "./use-entry-actions";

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

/** One saved payment: what it pays, and what can be done with it. */
export function HistoryRow({
  entry,
  onDelete,
  onSelect,
  selected,
}: {
  entry: PaymentRecord;
  /** Asks first; the table deletes. */
  onDelete: () => void;
  onSelect: (on: boolean) => void;
  selected: boolean;
}) {
  const t = useTranslations("History.page");
  const tHistory = useTranslations("History");
  const { copyEntry, downloadPdf, openEntry, togglePin } = useEntryActions();
  const shortDate = useShortDate();
  const amount = useAmount();
  return (
    <tr className={cn("border-b last:border-0", selected && "bg-link/5")}>
      <td className="py-2 pl-4">
        <Checkbox
          aria-label={t("selectRow", {
            name: entry.recipientName || entry.iban,
          })}
          checked={selected}
          onCheckedChange={(on) => onSelect(on)}
        />
      </td>
      <td className="py-2">
        {entry.name ? (
          <IconPin aria-label={t("pinned")} className="text-link size-4" />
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
            onClick={() => openEntry(entry)}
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
                    <DropdownMenuItem onClick={() => downloadPdf(entry)}>
                      <IconDownload />
                      {t("downloadPdf")}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onClick={() => copyEntry(entry)}>
                    <IconCopyPlus />
                    {t("copyInvoice")}
                  </DropdownMenuItem>
                </>
              ) : null}
              <DropdownMenuItem onClick={() => togglePin(entry)}>
                {entry.name ? <IconPinnedOff /> : <IconPin />}
                {entry.name ? t("unpin") : t("pin")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => onDelete()}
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
}
