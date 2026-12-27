"use client";

import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { usePaymentHistory } from "@/features/payment/store";
import { cn } from "@/lib/utils";
import { numberTakenBy } from "../form-rules";
import { DUE_DAYS, dueDate } from "../invoice";
import { updateDetails } from "../invoice-updates";
import { formatDate } from "../labels";
import type { Invoice } from "../types";
import { ChoiceGroup } from "./choice-group";
import { SectionTitle } from "./section-title";

/**
 * History keeps one invoice per number, so a number that already belongs to
 * an invoice for someone else is said before its PDF replaces that one.
 */
function NumberField({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.details");
  const history = usePaymentHistory();
  const otherCustomer = numberTakenBy(history, invoice);

  return (
    <Field>
      <FieldLabel htmlFor="inv-number">{t("number")}</FieldLabel>
      <FieldContent>
        <Input
          aria-describedby="inv-number-hint"
          className="font-mono"
          id="inv-number"
          maxLength={30}
          onChange={(event) => updateDetails({ number: event.target.value })}
          value={invoice.number}
        />
        <FieldDescription
          className={cn(otherCustomer && "text-amber-700 dark:text-amber-400")}
          id="inv-number-hint"
        >
          {otherCustomer
            ? t("numberTaken", { customer: otherCustomer })
            : t("numberHint")}
        </FieldDescription>
      </FieldContent>
    </Field>
  );
}

export function DetailsSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.details");
  const due = dueDate(invoice);

  return (
    <section aria-labelledby="inv-details" className="flex flex-col gap-8">
      <SectionTitle id="inv-details">{t("title")}</SectionTitle>
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
        <NumberField invoice={invoice} />
        <Field>
          <FieldLabel htmlFor="inv-issued">{t("issueDate")}</FieldLabel>
          <Input
            className="font-mono"
            id="inv-issued"
            onChange={(event) =>
              updateDetails({ issueDate: event.target.value })
            }
            type="date"
            value={invoice.issueDate}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="inv-delivery">
            {t("deliveryDate")}
            <span className="text-muted-foreground font-normal">
              {t("optional")}
            </span>
          </FieldLabel>
          <FieldContent>
            <Input
              className="font-mono"
              id="inv-delivery"
              onChange={(event) =>
                updateDetails({ deliveryDate: event.target.value })
              }
              type="date"
              value={invoice.deliveryDate}
            />
            <FieldDescription>{t("deliveryHint")}</FieldDescription>
          </FieldContent>
        </Field>
        <Field>
          <FieldLabel>{t("due")}</FieldLabel>
          <FieldContent>
            <ChoiceGroup
              label={t("due")}
              name="due-days"
              onChange={(value) => updateDetails({ dueDays: Number(value) })}
              options={DUE_DAYS.map((days) => ({
                label: t("days", { days }),
                value: String(days),
              }))}
              value={String(invoice.dueDays)}
            />
            {due ? (
              <FieldDescription>
                {t("dueOn", { date: formatDate(due) })}
              </FieldDescription>
            ) : null}
          </FieldContent>
        </Field>
      </div>
      <label
        className="flex items-center gap-3 text-sm"
        htmlFor="inv-bilingual"
      >
        <Checkbox
          checked={invoice.bilingual}
          id="inv-bilingual"
          onCheckedChange={(checked) => updateDetails({ bilingual: checked })}
        />
        {t("bilingual")}
      </label>
    </section>
  );
}
