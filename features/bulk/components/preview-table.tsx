"use client";

import { IconCheck, IconX } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatAmount, maskIban } from "@/lib/utils";
import type { ParsedRow } from "../csv-parser";

/** An invalid row shows its cell as written, next to what is wrong with it. */
function amountText({ rawAmount, row, valid }: ParsedRow): string {
  if (!valid) {
    return rawAmount || "-";
  }
  return row.amount ? formatAmount(row.amount, row.currency) : "-";
}

interface PreviewTableProps {
  rows: ParsedRow[];
}

export function PreviewTable({ rows }: PreviewTableProps) {
  const validCount = rows.filter((r) => r.valid).length;
  const invalidCount = rows.length - validCount;
  const t = useTranslations("Bulk");
  const tHistory = useTranslations("History");

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-xs">
        <span className="text-muted-foreground">
          {t("total")}{" "}
          <span className="text-foreground font-medium">{rows.length}</span>
        </span>
        <span className="text-green-600 dark:text-green-400">
          {t("valid")} {validCount}
        </span>
        {invalidCount > 0 && (
          <span className="text-destructive">
            {t("invalid")} {invalidCount}
          </span>
        )}
      </div>

      <div className="max-h-80 overflow-auto border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">#</TableHead>
              <TableHead className="w-8" />
              <TableHead>IBAN</TableHead>
              <TableHead>{tHistory("amount")}</TableHead>
              <TableHead>{t("noteColumn")}</TableHead>
              <TableHead>{t("errorColumn")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((parsed) => (
              <TableRow key={parsed.row.rowNumber}>
                <TableCell className="text-muted-foreground">
                  {parsed.row.rowNumber}
                </TableCell>
                <TableCell>
                  {parsed.valid ? (
                    <IconCheck className="size-4 text-green-600 dark:text-green-400" />
                  ) : (
                    <IconX className="text-destructive size-4" />
                  )}
                </TableCell>
                <TableCell className="font-mono">
                  {maskIban(parsed.row.iban)}
                </TableCell>
                <TableCell>{amountText(parsed)}</TableCell>
                <TableCell className="text-muted-foreground max-w-32 truncate">
                  {parsed.row.paymentNote ?? "-"}
                </TableCell>
                <TableCell className="text-destructive max-w-48">
                  {parsed.errors.join(", ") || "-"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
