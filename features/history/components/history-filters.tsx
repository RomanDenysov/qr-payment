"use client";

import { IconChevronDown, IconSearch } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ChoiceGroup } from "@/features/invoice/components/choice-group";
import type { PaymentFormat } from "@/features/payment/format";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { FormatFilter, HistoryFilter } from "../history-list";

const FORMATS: PaymentFormat[] = ["bysquare", "spayd", "epc"];

/** Search, plain QR or invoice (once there is one), and the format. */
export function HistoryFilters({
  filter,
  hasInvoices,
  onChange,
}: {
  filter: HistoryFilter;
  hasInvoices: boolean;
  onChange: (filter: HistoryFilter) => void;
}) {
  const t = useTranslations("History.page");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-80">
        <IconSearch
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          aria-label={t("search")}
          className="pl-9"
          onChange={(event) =>
            onChange({ ...filter, query: event.target.value })
          }
          placeholder={t("search")}
          type="search"
          value={filter.query}
        />
      </div>
      {hasInvoices ? (
        <ChoiceGroup
          label={t("kindLabel")}
          name="history-kind"
          onChange={(kind) => onChange({ ...filter, kind })}
          options={[
            { label: t("kindAll"), value: "all" },
            { label: t("kindQr"), value: "qr" },
            { label: t("kindInvoice"), value: "invoice" },
          ]}
          value={filter.kind}
        />
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button className="h-10" variant="outline" />}
        >
          {t("formatLabel")}:{" "}
          {filter.format === "all"
            ? t("formatAll")
            : FORMAT_LABELS[filter.format]}
          <IconChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup
            onValueChange={(value) =>
              onChange({ ...filter, format: value as FormatFilter })
            }
            value={filter.format}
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
  );
}
