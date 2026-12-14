"use client";

import {
  IconArrowRight,
  IconHistory,
  IconPin,
  IconPinnedOff,
  IconX,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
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
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { pinNote } from "@/features/history/entry-label";
import { useDraftActions } from "@/features/payment/draft-store";
import type { PaymentRecord } from "@/features/payment/schema";
import {
  useHistoryReady,
  usePaymentActions,
  usePaymentHistory,
} from "@/features/payment/store";
import { Link } from "@/i18n/navigation";
import { cn, maskIban } from "@/lib/utils";

/** Pinned entries first, then the newest. */
function ordered(history: PaymentRecord[]): PaymentRecord[] {
  return [...history].sort((a, b) => {
    if (Boolean(a.name) !== Boolean(b.name)) {
      return a.name ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Quick access from the header: pick a payment to fill the form, pin it or
 * remove it. Search, export and selection live on the full history page.
 */
export function HistorySheet({ onOpen }: { onOpen?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const history = usePaymentHistory();
  const ready = useHistoryReady();
  const { removeFromStorage, nameEntry, unnameEntry } = usePaymentActions();
  const { forgetHistory, load } = useDraftActions();
  const t = useTranslations("History");
  const locale = useLocale();

  const label = (entry: PaymentRecord) =>
    entry.invoice
      ? [
          t("invoiceLabel", { number: entry.invoice.number }),
          entry.invoice.customer.name,
        ]
          .filter(Boolean)
          .join(" · ")
      : entry.recipientName || maskIban(entry.iban);
  const formatAmount = (entry: PaymentRecord) =>
    entry.amount
      ? new Intl.NumberFormat(locale, {
          currency: entry.currency ?? "EUR",
          style: "currency",
        }).format(entry.amount)
      : null;

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeZone: "Europe/Bratislava",
    }).format(new Date(value));

  const togglePin = (entry: PaymentRecord) => {
    if (entry.name) {
      unnameEntry(entry.id);
      track("history_entry_unpinned");
    } else {
      nameEntry(entry.id, entry.recipientName || entry.iban);
      track("history_entry_pinned");
    }
  };

  return (
    <Sheet
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          onOpen?.();
        }
      }}
      open={open}
    >
      <SheetTrigger
        aria-label={`${t("title")} (${history.length})`}
        className={cn(buttonVariants({ variant: "outline", size: "default" }))}
      >
        <IconHistory />
        <span className="hidden sm:inline">{t("title")}</span>
        {history.length > 0 ? (
          <span className="text-muted-foreground tabular-nums">
            {history.length}
          </span>
        ) : null}
      </SheetTrigger>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>
            {t("title")}{" "}
            <span className="text-muted-foreground font-normal tabular-nums">
              {history.length}
            </span>
          </SheetTitle>
        </SheetHeader>

        {ready ? null : <div aria-hidden className="flex-1" />}
        {ready && history.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">
            {t("page.emptyText")}
          </p>
        ) : null}
        {history.length > 0 ? (
          <ul className="flex-1 overflow-auto">
            {ordered(history).map((entry) => {
              const amount = formatAmount(entry);
              return (
                <li className="flex items-center border-b" key={entry.id}>
                  <button
                    aria-label={`${t("fillForm")}: ${entry.recipientName || entry.iban}`}
                    className="hover:bg-muted flex min-w-0 grow flex-col gap-0.5 px-4 py-3 text-left"
                    onClick={() => {
                      load(entry, { fromHistory: true });
                      track("history_item_selected", { source: "sheet" });
                      setOpen(false);
                    }}
                    type="button"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
                        {entry.name ? (
                          <IconPin
                            aria-label={t("page.pinned")}
                            className="text-link size-3.5 shrink-0"
                          />
                        ) : null}
                        <span className="truncate">{label(entry)}</span>
                        {pinNote(entry) ? (
                          <span className="text-muted-foreground truncate font-normal">
                            · {pinNote(entry)}
                          </span>
                        ) : null}
                      </span>
                      {amount ? (
                        <span className="shrink-0 font-mono text-sm tabular-nums">
                          {amount}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground flex justify-between gap-3 text-xs">
                      <span className="font-mono">{maskIban(entry.iban)}</span>
                      <span className="tabular-nums">
                        {formatDate(entry.createdAt)}
                      </span>
                    </span>
                  </button>
                  <button
                    aria-label={entry.name ? t("unpin") : t("pin")}
                    aria-pressed={Boolean(entry.name)}
                    className="text-muted-foreground hover:text-foreground flex size-10 shrink-0 items-center justify-center"
                    onClick={() => togglePin(entry)}
                    type="button"
                  >
                    {entry.name ? (
                      <IconPinnedOff className="size-4" />
                    ) : (
                      <IconPin className="size-4" />
                    )}
                  </button>
                  <button
                    aria-label={t("deleteRecord")}
                    className="text-muted-foreground hover:text-destructive mr-2 flex size-10 shrink-0 items-center justify-center"
                    onClick={() => setDeleting(entry.id)}
                    type="button"
                  >
                    <IconX className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="border-t p-4">
          <Link
            className="text-link inline-flex items-center gap-1 text-sm underline underline-offset-2"
            href="/historia"
            onClick={() => setOpen(false)}
          >
            {t("page.showAll")}
            <IconArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        <AlertDialog
          onOpenChange={(next) => {
            if (!next) {
              setDeleting(null);
            }
          }}
          open={deleting !== null}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteRecordConfirm")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("deleteRecordDescription")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (deleting) {
                    removeFromStorage(deleting);
                    forgetHistory(deleting);
                  }
                  setDeleting(null);
                }}
              >
                {t("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
