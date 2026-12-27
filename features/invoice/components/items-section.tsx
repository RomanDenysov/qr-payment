"use client";

import { IconPlus, IconX } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import { CurrencyInput } from "@/components/currency-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaymentFormat } from "@/features/payment/format";
import type { Currency } from "@/features/payment/schema";
import { cn } from "@/lib/utils";
import { invoiceTotal, lineTotal, newItem } from "../invoice";
import { updateDetails, updateItem, updateItems } from "../invoice-updates";
import { formatMoney } from "../labels";
import type { Invoice, InvoiceItem } from "../types";
import { ChoiceGroup } from "./choice-group";
import { QuantityInput } from "./quantity-input";
import { SectionTitle } from "./section-title";

/** Two rows in a narrow form (a phone), one row once the item list is 32rem wide. */
const ITEM_GRID =
  "grid grid-cols-[48px_44px_minmax(0,1fr)_56px_40px] gap-2 [grid-template-areas:'d_d_d_d_x'_'q_u_p_t_t'] @lg:grid-cols-[minmax(0,1fr)_56px_48px_104px_104px_32px] @lg:[grid-template-areas:'d_q_u_p_t_x']";

function ItemRow({
  currency,
  index,
  item,
  onRemove,
}: {
  currency: Currency;
  index: number;
  item: InvoiceItem;
  onRemove: (() => void) | null;
}) {
  const t = useTranslations("Invoice.items");
  const locale = useLocale();
  return (
    <div className={cn(ITEM_GRID, "items-center px-3 py-2")}>
      <Input
        aria-label={t("descriptionOf", { index: index + 1 })}
        className="[grid-area:d]"
        id={`item-${index}-desc`}
        maxLength={200}
        onChange={(event) =>
          updateItem(item.id, { description: event.target.value })
        }
        placeholder={t("descriptionPlaceholder")}
        value={item.description}
      />
      <div className="[grid-area:q]">
        <QuantityInput
          aria-label={t("quantityOf", { index: index + 1 })}
          onChange={(quantity) => updateItem(item.id, { quantity })}
          value={item.quantity}
        />
      </div>
      <Input
        aria-label={t("unitOf", { index: index + 1 })}
        className="px-2 [grid-area:u]"
        maxLength={8}
        onChange={(event) => updateItem(item.id, { unit: event.target.value })}
        placeholder={t("unitPlaceholder")}
        value={item.unit}
      />
      <div className="[grid-area:p]">
        <CurrencyInput
          aria-label={t("unitPriceOf", { currency, index: index + 1 })}
          className="px-2 text-right font-mono"
          currency={null}
          id={`item-${index}-price`}
          onChange={(unitPrice) => updateItem(item.id, { unitPrice })}
          value={item.unitPrice}
        />
      </div>
      <span className="text-right text-sm tabular-nums [grid-area:t]">
        {formatMoney(lineTotal(item), currency, locale === "cs" ? "cs" : "sk")}
      </span>
      <div className="flex justify-end [grid-area:x]">
        {onRemove ? (
          <Button
            aria-label={t("remove", { index: index + 1 })}
            className="size-10 p-0 @lg:w-8"
            onClick={onRemove}
            type="button"
            variant="ghost"
          >
            <IconX />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function ItemsSection({
  invoice,
  format,
}: {
  format: PaymentFormat;
  invoice: Invoice;
}) {
  const t = useTranslations("Invoice.items");
  const locale = useLocale();
  const total = invoiceTotal(invoice.items);

  return (
    <section aria-labelledby="inv-items" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle id="inv-items">{t("title")}</SectionTitle>
        {format === "epc" ? (
          <span className="text-muted-foreground text-sm">{t("epcEuro")}</span>
        ) : (
          <ChoiceGroup
            className="w-32"
            label={t("currency")}
            name="invoice-currency"
            onChange={(currency) => updateDetails({ currency })}
            options={[
              { label: "EUR", value: "EUR" as const },
              { label: "CZK", value: "CZK" as const },
            ]}
            value={invoice.currency}
          />
        )}
      </div>
      <div className="bg-card @container border pb-3">
        <div
          aria-hidden
          className={cn(
            ITEM_GRID,
            "text-muted-foreground hidden border-b px-3 py-2 text-xs @lg:grid"
          )}
        >
          <span>{t("description")}</span>
          <span className="text-right">{t("quantity")}</span>
          <span>{t("unit")}</span>
          <span className="text-right">{t("unitPrice")}</span>
          <span className="text-right">{t("total")}</span>
          <span />
        </div>
        {invoice.items.map((item, index) => (
          <ItemRow
            currency={invoice.currency}
            index={index}
            item={item}
            key={item.id}
            onRemove={
              invoice.items.length > 1
                ? () =>
                    updateItems((items) =>
                      items.filter((entry) => entry.id !== item.id)
                    )
                : null
            }
          />
        ))}
        <div className="px-3 pt-1">
          <Button
            className="h-9"
            onClick={() => {
              updateItems((items) => [...items, newItem()]);
              track("invoice_item_added", { count: invoice.items.length + 1 });
            }}
            type="button"
            variant="outline"
          >
            <IconPlus />
            {t("add")}
          </Button>
        </div>
        <div className="mx-3 mt-3 flex items-baseline justify-between border-t pt-3">
          <span className="font-medium">{t("totalDue")}</span>
          <span className="font-mono text-xl font-semibold tabular-nums">
            {formatMoney(
              total,
              invoice.currency,
              locale === "cs" ? "cs" : "sk"
            )}
          </span>
        </div>
      </div>
    </section>
  );
}
