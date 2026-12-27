"use client";

import { track } from "@vercel/analytics";
import { friendlyFormatIBAN } from "ibantools";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormatLine } from "@/features/payment/components/format-line";
import { useDraft } from "@/features/payment/draft-store";
import { FORMAT_LABELS } from "@/features/payment/format";
import { formatForPayer, invoiceVs } from "../invoice";
import { chooseInvoiceFormat } from "../invoice-draft";
import { updateDetails } from "../invoice-updates";
import { formatMoney } from "../labels";
import type { Invoice } from "../types";
import { SectionTitle } from "./section-title";

export function PaymentSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.payment");
  const draft = useDraft();
  const locale = useLocale();
  const [editingVs, setEditingVs] = useState(Boolean(invoice.vsOverride));
  const { data } = draft;
  const epc = data.format === "epc";
  const summary = [
    FORMAT_LABELS[data.format],
    friendlyFormatIBAN(data.iban) ?? data.iban,
    formatMoney(
      data.amount,
      data.currency ?? "EUR",
      locale === "cs" ? "cs" : "sk"
    ),
    epc ? null : data.variableSymbol && `VS ${data.variableSymbol}`,
  ].filter(Boolean);

  return (
    <section aria-labelledby="inv-payment" className="flex flex-col gap-3">
      <SectionTitle id="inv-payment">{t("title")}</SectionTitle>
      <p className="font-mono text-sm break-words tabular-nums">
        {summary.join(" · ")}
      </p>
      <p className="text-muted-foreground text-sm">
        {epc ? t("hintEpc") : t("hint")}
      </p>
      <FormatLine
        chosen={Boolean(draft.formatChosen)}
        format={data.format}
        onChoose={(format) => {
          chooseInvoiceFormat(format);
          track("format_selected", { format });
        }}
        reason={formatForPayer(invoice) === data.format ? t("byPayer") : null}
      />
      {epc ? null : (
        <div className="flex flex-wrap items-end gap-3">
          {editingVs ? (
            <Field className="w-48">
              <FieldLabel htmlFor="vs">{t("vs")}</FieldLabel>
              <Input
                className="font-mono"
                id="vs"
                inputMode="numeric"
                maxLength={10}
                onChange={(event) =>
                  updateDetails({
                    vsOverride: event.target.value.replace(/\D/gu, ""),
                  })
                }
                placeholder={invoiceVs({ ...invoice, vsOverride: "" })}
                value={invoice.vsOverride}
              />
            </Field>
          ) : null}
          <button
            className="text-link hover:text-foreground h-10 text-sm underline underline-offset-2"
            onClick={() => {
              if (editingVs) {
                updateDetails({ vsOverride: "" });
              }
              setEditingVs(!editingVs);
            }}
            type="button"
          >
            {editingVs ? t("vsFromNumber") : t("changeVs")}
          </button>
        </div>
      )}
    </section>
  );
}
