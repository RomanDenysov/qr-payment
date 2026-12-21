"use client";

import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconFilePlus,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { friendlyFormatIBAN } from "ibantools";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { CurrencyInput } from "@/components/currency-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormatLine } from "@/features/payment/components/format-line";
import {
  useDraft,
  useDraftActions,
  useDraftInvoice,
} from "@/features/payment/draft-store";
import type { PaymentFormat } from "@/features/payment/format";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { Currency } from "@/features/payment/schema";
import { findIssuedInvoice, usePaymentHistory } from "@/features/payment/store";
import { useUndo } from "@/features/payment/undo";
import { useDraftStatus } from "@/features/payment/use-draft-status";
import { cn } from "@/lib/utils";
import {
  currencyForSupplier,
  DUE_DAYS,
  dueDate,
  EU_COUNTRIES,
  emptySupplier,
  formatForPayer,
  invoiceTotal,
  invoiceVs,
  isCrossBorder,
  lineTotal,
  newItem,
} from "../invoice";
import { formatDate, formatMoney } from "../labels";
import type {
  Customer,
  Invoice,
  InvoiceItem,
  Supplier,
  SupplierCountry,
} from "../types";
import { ChoiceGroup } from "./choice-group";
import { QuantityInput } from "./quantity-input";

/** Registration for VAT under § 7a before a service to a business in another EU country (Finančná správa). */
const SK_7A_URL =
  "https://www.financnasprava.sk/sk/podnikatelia/dane/dan-z-pridanej-hodnoty/registracia-dph";

const selectClass =
  "border-input bg-card focus-visible:border-foreground h-10 w-full rounded-none border px-3 text-base outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--foreground)]";

type CustomerChoice = "SK" | "CZ" | "person" | "EU";

function customerChoice(customer: Customer): CustomerChoice {
  if (customer.kind === "person") {
    return "person";
  }
  if (customer.country === "SK" || customer.country === "CZ") {
    return customer.country;
  }
  return "EU";
}

function errorList(message: string | undefined) {
  return message ? [{ message }] : undefined;
}

function useInvoiceUpdates() {
  const { updateInvoice } = useDraftActions();
  return {
    update: (change: Partial<Invoice>) =>
      updateInvoice((invoice) => ({ ...invoice, ...change })),
    updateCustomer: (change: Partial<Customer>) =>
      updateInvoice((invoice) => ({
        ...invoice,
        customer: { ...invoice.customer, ...change },
      })),
    updateItem: (id: string, change: Partial<InvoiceItem>) =>
      updateInvoice((invoice) => ({
        ...invoice,
        items: invoice.items.map((item) =>
          item.id === id ? { ...item, ...change } : item
        ),
      })),
    updateItems: (change: (items: InvoiceItem[]) => InvoiceItem[]) =>
      updateInvoice((invoice) => ({
        ...invoice,
        items: change(invoice.items),
      })),
    updateSupplier: (change: Partial<Supplier>) =>
      updateInvoice((invoice) => ({
        ...invoice,
        supplier: { ...invoice.supplier, ...change },
      })),
  };
}

function SectionTitle({ children, id }: { children: string; id: string }) {
  return (
    <h2 className="text-xl font-semibold" id={id}>
      {children}
    </h2>
  );
}

function supplierComplete(supplier: Supplier): boolean {
  return [
    supplier.name,
    supplier.street,
    supplier.city,
    supplier.ico,
    supplier.register,
    supplier.iban,
  ].every((value) => value.trim().length > 0);
}

function SupplierSummary({
  onEdit,
  supplier,
}: {
  onEdit: () => void;
  supplier: Supplier;
}) {
  const t = useTranslations("Invoice.supplier");
  const ids = [
    supplier.ico && `IČO ${supplier.ico}`,
    supplier.country === "SK" && supplier.dic && `DIČ ${supplier.dic}`,
    supplier.vatId &&
      `${supplier.country === "CZ" ? "DIČ" : "IČ DPH"} ${supplier.vatId}`,
  ].filter(Boolean);
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="text-muted-foreground flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="text-foreground text-base font-semibold">
          {supplier.name}
        </span>
        <span>{[supplier.street, supplier.city].join(", ")}</span>
        {ids.length > 0 ? <span>{ids.join(" · ")}</span> : null}
        <span>{supplier.register}</span>
        <span>
          {t("account")}{" "}
          <span className="text-foreground font-mono tabular-nums">
            {friendlyFormatIBAN(supplier.iban) ?? supplier.iban}
          </span>
        </span>
      </div>
      <Button
        className="h-9 shrink-0"
        onClick={onEdit}
        type="button"
        variant="outline"
      >
        {t("edit")}
      </Button>
    </div>
  );
}

function SupplierFields({
  onDone,
  supplier,
}: {
  onDone: (() => void) | null;
  supplier: Supplier;
}) {
  const t = useTranslations("Invoice.supplier");
  const tInvoice = useTranslations("Invoice");
  const { update, updateSupplier } = useInvoiceUpdates();
  const { touch } = useDraftActions();
  const { visibleErrors } = useDraftStatus();
  const czech = supplier.country === "CZ";

  const setCountry = (country: SupplierCountry) => {
    updateSupplier({ country });
    update({ currency: currencyForSupplier(country) });
  };

  return (
    <div className="flex flex-col gap-8">
      <Field>
        <FieldLabel>{t("country")}</FieldLabel>
        <ChoiceGroup
          label={t("country")}
          name="supplier-country"
          onChange={setCountry}
          options={[
            { label: t("countrySK"), value: "SK" },
            { label: t("countryCZ"), value: "CZ" },
          ]}
          value={supplier.country}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="recipient">{t("name")}</FieldLabel>
        <FieldContent>
          <Input
            aria-invalid={visibleErrors.recipientName ? true : undefined}
            autoComplete="organization"
            id="recipient"
            maxLength={120}
            onBlur={() => touch("recipientName")}
            onChange={(event) => updateSupplier({ name: event.target.value })}
            value={supplier.name}
          />
          <FieldError errors={errorList(visibleErrors.recipientName)} />
        </FieldContent>
      </Field>
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="sup-street">{t("street")}</FieldLabel>
          <Input
            autoComplete="address-line1"
            id="sup-street"
            onChange={(event) => updateSupplier({ street: event.target.value })}
            value={supplier.street}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="sup-city">{t("city")}</FieldLabel>
          <Input
            id="sup-city"
            onChange={(event) => updateSupplier({ city: event.target.value })}
            placeholder={tInvoice("example", {
              value: czech ? "120 00 Praha 2" : "040 01 Košice",
            })}
            value={supplier.city}
          />
        </Field>
      </div>
      <div
        className={cn(
          "grid gap-x-4 gap-y-8",
          czech ? "grid-cols-2" : "grid-cols-3"
        )}
      >
        <Field>
          <FieldLabel htmlFor="sup-ico">IČO</FieldLabel>
          <Input
            className="font-mono"
            id="sup-ico"
            inputMode="numeric"
            onChange={(event) => updateSupplier({ ico: event.target.value })}
            value={supplier.ico}
          />
        </Field>
        {czech ? null : (
          <Field>
            <FieldLabel htmlFor="sup-dic">DIČ</FieldLabel>
            <Input
              className="font-mono"
              id="sup-dic"
              inputMode="numeric"
              onChange={(event) => updateSupplier({ dic: event.target.value })}
              value={supplier.dic}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="sup-vatid">
            {czech ? "DIČ" : "IČ DPH"}
            <span className="text-muted-foreground font-normal">
              {t("ifAny")}
            </span>
          </FieldLabel>
          <Input
            className="font-mono"
            id="sup-vatid"
            onChange={(event) =>
              updateSupplier({ vatId: event.target.value.toUpperCase() })
            }
            placeholder={tInvoice("example", {
              value: czech ? "CZ12345678" : "SK2023456789",
            })}
            value={supplier.vatId}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="sup-register">{t("register")}</FieldLabel>
        <FieldContent>
          <Input
            id="sup-register"
            onChange={(event) =>
              updateSupplier({ register: event.target.value })
            }
            value={supplier.register}
          />
          <FieldDescription>
            {czech ? t("registerHintCZ") : t("registerHintSK")}
          </FieldDescription>
        </FieldContent>
      </Field>
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-[minmax(0,1fr)_140px]">
        <Field>
          <FieldLabel htmlFor="iban">IBAN</FieldLabel>
          <FieldContent>
            <Input
              aria-invalid={visibleErrors.iban ? true : undefined}
              autoComplete="off"
              className="font-mono"
              id="iban"
              onBlur={() => touch("iban")}
              onChange={(event) => updateSupplier({ iban: event.target.value })}
              spellCheck={false}
              value={supplier.iban}
            />
            <FieldError errors={errorList(visibleErrors.iban)} />
          </FieldContent>
        </Field>
        <Field>
          <FieldLabel htmlFor="sup-bic">
            BIC
            <span className="text-muted-foreground font-normal">
              {t("optional")}
            </span>
          </FieldLabel>
          <Input
            className="font-mono"
            id="sup-bic"
            maxLength={11}
            onChange={(event) =>
              updateSupplier({ bic: event.target.value.toUpperCase() })
            }
            value={supplier.bic}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onDone ? (
          <Button
            className="h-9"
            onClick={onDone}
            type="button"
            variant="outline"
          >
            {t("done")}
          </Button>
        ) : (
          <span />
        )}
        <button
          className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-2"
          onClick={() => {
            updateSupplier(emptySupplier(supplier.country));
            track("invoice_profile_cleared");
          }}
          type="button"
        >
          {t("clear")}
        </button>
      </div>
    </div>
  );
}

function SupplierSection({
  forceOpen,
  supplier,
}: {
  /** An error or a missing detail the user has to see. */
  forceOpen: boolean;
  supplier: Supplier;
}) {
  const t = useTranslations("Invoice.supplier");
  const { updateSupplier } = useInvoiceUpdates();
  const complete = supplierComplete(supplier);
  const [editing, setEditing] = useState(false);
  const open = editing || forceOpen || !complete;
  let vatValue: "no" | "yes" | null = null;
  if (supplier.vatPayer !== null) {
    vatValue = supplier.vatPayer ? "yes" : "no";
  }

  return (
    <section aria-labelledby="inv-supplier" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionTitle id="inv-supplier">{t("title")}</SectionTitle>
        <span className="text-muted-foreground text-xs">{t("stored")}</span>
      </div>
      <div className="bg-card flex flex-col gap-8 border p-6">
        {open ? (
          <SupplierFields
            onDone={complete && !forceOpen ? () => setEditing(false) : null}
            supplier={supplier}
          />
        ) : (
          <SupplierSummary
            onEdit={() => setEditing(true)}
            supplier={supplier}
          />
        )}
        <div className="grid items-center gap-x-4 gap-y-1 border-t pt-6 sm:grid-cols-[minmax(0,1fr)_200px]">
          <span className="text-sm font-medium">{t("vatQuestion")}</span>
          <ChoiceGroup
            id="sup-vat"
            label={t("vatQuestion")}
            name="vat-payer"
            onChange={(value) => updateSupplier({ vatPayer: value === "yes" })}
            options={[
              { label: t("vatNo"), value: "no" },
              { label: t("vatYes"), value: "yes" },
            ]}
            value={vatValue}
          />
          <span className="text-muted-foreground text-xs sm:col-span-2">
            {supplier.vatPayer === true ? t("vatYesHint") : t("vatHint")}
          </span>
        </div>
      </div>
    </section>
  );
}

function CustomerIds({
  abroad,
  choice,
  customer,
}: {
  abroad: boolean;
  choice: CustomerChoice;
  customer: Customer;
}) {
  const t = useTranslations("Invoice.customer");
  const { updateCustomer } = useInvoiceUpdates();
  const czechParty = customer.country === "CZ";
  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-8",
        choice === "SK" ? "grid-cols-3" : "grid-cols-2"
      )}
    >
      {choice === "EU" ? null : (
        <Field>
          <FieldLabel htmlFor="cus-ico">IČO</FieldLabel>
          <Input
            className="font-mono"
            id="cus-ico"
            inputMode="numeric"
            onChange={(event) => updateCustomer({ ico: event.target.value })}
            value={customer.ico}
          />
        </Field>
      )}
      {choice === "SK" ? (
        <Field>
          <FieldLabel htmlFor="cus-dic">DIČ</FieldLabel>
          <Input
            className="font-mono"
            id="cus-dic"
            inputMode="numeric"
            onChange={(event) => updateCustomer({ dic: event.target.value })}
            value={customer.dic}
          />
        </Field>
      ) : null}
      <Field>
        <FieldLabel htmlFor="cus-vat">
          {czechParty ? "DIČ" : t("vatId")}
          {abroad ? null : (
            <span className="text-muted-foreground font-normal">
              {t("ifAny")}
            </span>
          )}
        </FieldLabel>
        <Input
          className="font-mono"
          id="cus-vat"
          onChange={(event) =>
            updateCustomer({ vatId: event.target.value.toUpperCase() })
          }
          placeholder={`${customer.country}…`}
          value={customer.vatId}
        />
      </Field>
    </div>
  );
}

function AbroadNotice({ country }: { country: SupplierCountry }) {
  const t = useTranslations("Invoice.customer");
  return (
    <div className="bg-card border-l-link flex flex-col gap-2 border border-l-4 p-4 text-sm">
      <p className="font-semibold">{t("abroad.title")}</p>
      <p className="text-muted-foreground">
        {country === "CZ" ? t("abroad.textCZ") : t("abroad.textSK")}
      </p>
      {country === "SK" ? (
        <a
          className="text-link self-start underline underline-offset-2"
          href={SK_7A_URL}
          rel="noopener"
          target="_blank"
        >
          {t("abroad.link")}
        </a>
      ) : null}
    </div>
  );
}

function CustomerSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.customer");
  const locale = useLocale();
  const { updateCustomer } = useInvoiceUpdates();
  const { customer, supplier } = invoice;
  const choice = customerChoice(customer);
  const business = customer.kind === "business";
  const domestic = supplier.country;
  const abroad = isCrossBorder(invoice);
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const foreignCountries = EU_COUNTRIES.filter(
    (code) => code !== "SK" && code !== "CZ"
  )
    .map((code) => ({ code, name: regionNames.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  const choose = (next: CustomerChoice) => {
    if (next === "person") {
      updateCustomer({ kind: "person" });
    } else if (next === "EU") {
      updateCustomer({
        // A private person keeps the country picked for them before.
        country:
          customer.country === "SK" || customer.country === "CZ"
            ? "DE"
            : customer.country,
        kind: "business",
      });
    } else {
      updateCustomer({ country: next, kind: "business" });
    }
  };

  const options: { label: string; value: CustomerChoice }[] = [
    { label: t(`kind.${domestic}`), value: domestic },
    {
      label: t(`kind.${domestic === "SK" ? "CZ" : "SK"}`),
      value: domestic === "SK" ? "CZ" : "SK",
    },
    { label: t("kind.person"), value: "person" },
    { label: t("kind.EU"), value: "EU" },
  ];
  return (
    <section aria-labelledby="inv-customer" className="flex flex-col gap-8">
      <SectionTitle id="inv-customer">{t("title")}</SectionTitle>
      <Field>
        <FieldLabel>{t("who")}</FieldLabel>
        <ChoiceGroup
          className="grid-flow-row grid-cols-2 sm:grid-flow-col sm:grid-cols-none [&>label:nth-of-type(3)]:border-l-0 sm:[&>label:nth-of-type(3)]:border-l [&>label:nth-of-type(n+3)]:border-t sm:[&>label:nth-of-type(n+3)]:border-t-0"
          label={t("who")}
          name="customer-kind"
          onChange={choose}
          options={options}
          value={choice}
        />
      </Field>
      {choice === "EU" ? (
        <Field>
          <FieldLabel htmlFor="cus-country">{t("country")}</FieldLabel>
          <select
            className={selectClass}
            id="cus-country"
            onChange={(event) =>
              updateCustomer({ country: event.target.value })
            }
            value={customer.country}
          >
            {foreignCountries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field>
        <FieldLabel htmlFor="cus-name">
          {business ? t("businessName") : t("personName")}
        </FieldLabel>
        <Input
          id="cus-name"
          onChange={(event) => updateCustomer({ name: event.target.value })}
          value={customer.name}
        />
      </Field>
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="cus-street">
            {t("street")}
            {business ? null : (
              <span className="text-muted-foreground font-normal">
                {t("optional")}
              </span>
            )}
          </FieldLabel>
          <Input
            id="cus-street"
            onChange={(event) => updateCustomer({ street: event.target.value })}
            value={customer.street}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="cus-city">
            {t("city")}
            {business ? null : (
              <span className="text-muted-foreground font-normal">
                {t("optional")}
              </span>
            )}
          </FieldLabel>
          <Input
            id="cus-city"
            onChange={(event) => updateCustomer({ city: event.target.value })}
            value={customer.city}
          />
        </Field>
      </div>
      {business ? (
        <CustomerIds abroad={abroad} choice={choice} customer={customer} />
      ) : null}
      {abroad ? <AbroadNotice country={supplier.country} /> : null}
    </section>
  );
}

/**
 * History keeps one invoice per number, so a number that already belongs to
 * an invoice for someone else is said before its PDF replaces that one.
 */
function NumberField({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.details");
  const { update } = useInvoiceUpdates();
  const history = usePaymentHistory();
  const taken = findIssuedInvoice(history, invoice.number)?.invoice;
  const otherCustomer =
    taken &&
    invoice.number.trim() !== "" &&
    taken.customer.name.trim() !== invoice.customer.name.trim()
      ? taken.customer.name.trim()
      : null;

  return (
    <Field>
      <FieldLabel htmlFor="inv-number">{t("number")}</FieldLabel>
      <FieldContent>
        <Input
          aria-describedby="inv-number-hint"
          className="font-mono"
          id="inv-number"
          maxLength={30}
          onChange={(event) => update({ number: event.target.value })}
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

function DetailsSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.details");
  const { update } = useInvoiceUpdates();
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
            onChange={(event) => update({ issueDate: event.target.value })}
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
              onChange={(event) => update({ deliveryDate: event.target.value })}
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
              onChange={(value) => update({ dueDays: Number(value) })}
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
          onCheckedChange={(checked) => update({ bilingual: checked })}
        />
        {t("bilingual")}
      </label>
    </section>
  );
}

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
  const { updateItem } = useInvoiceUpdates();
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

function ItemsSection({
  invoice,
  format,
}: {
  format: PaymentFormat;
  invoice: Invoice;
}) {
  const t = useTranslations("Invoice.items");
  const locale = useLocale();
  const { update, updateItems } = useInvoiceUpdates();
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
            onChange={(currency) => update({ currency })}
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

function PaymentSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.payment");
  const draft = useDraft();
  const { chooseFormat } = useDraftActions();
  const { update } = useInvoiceUpdates();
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
          chooseFormat(format);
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
                  update({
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
                update({ vsOverride: "" });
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

/**
 * The invoice form: supplier (remembered in this browser), customer,
 * dates, items. The QR's account, amount and variable symbol follow from it,
 * so the invoice and the payment cannot disagree.
 */
export function InvoiceForm() {
  const invoice = useDraftInvoice();
  const draft = useDraft();
  const { clear } = useDraftActions();
  const { errors } = useDraftStatus();
  const { canRedo, canUndo, redo, undo } = useUndo();
  const t = useTranslations("Invoice");
  const tUndo = useTranslations("Undo");

  if (!invoice) {
    return null;
  }
  // Any payment error in the supplier's fields, shown or not: the missing
  // list links to them, so they must be on screen.
  const supplierNeedsAttention =
    Boolean(errors.iban || errors.recipientName || errors.bic) ||
    (isCrossBorder(invoice) && !invoice.supplier.vatId.trim());

  return (
    <form
      className="flex min-w-0 flex-col gap-16"
      onSubmit={(event) => event.preventDefault()}
    >
      <SupplierSection
        forceOpen={supplierNeedsAttention}
        supplier={invoice.supplier}
      />
      <CustomerSection invoice={invoice} />
      <DetailsSection invoice={invoice} />
      <ItemsSection format={draft.data.format} invoice={invoice} />
      <PaymentSection invoice={invoice} key={draft.id} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-6">
        <Button
          className="text-muted-foreground -ml-2.5"
          onClick={() => {
            clear();
            track("invoice_started", { source: "new" });
          }}
          type="button"
          variant="ghost"
        >
          <IconFilePlus />
          {t("newInvoice")}
        </Button>
        <div className="flex items-center gap-1">
          <Button
            aria-label={tUndo("undo")}
            disabled={!canUndo}
            onClick={undo}
            size="icon"
            title={tUndo("undoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowBackUp />
          </Button>
          <Button
            aria-label={tUndo("redo")}
            disabled={!canRedo}
            onClick={redo}
            size="icon"
            title={tUndo("redoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowForwardUp />
          </Button>
        </div>
      </div>
    </form>
  );
}
