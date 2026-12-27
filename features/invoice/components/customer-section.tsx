"use client";

import { useLocale, useTranslations } from "next-intl";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CustomerChoice } from "../form-rules";
import { customerChoice, customerFor, foreignCountries } from "../form-rules";
import { isCrossBorder } from "../invoice";
import { updateCustomer } from "../invoice-updates";
import type { Customer, Invoice, SupplierCountry } from "../types";
import { ChoiceGroup } from "./choice-group";
import { SectionTitle } from "./section-title";

/** Registration for VAT under § 7a before a service to a business in another EU country (Finančná správa). */
const SK_7A_URL =
  "https://www.financnasprava.sk/sk/podnikatelia/dane/dan-z-pridanej-hodnoty/registracia-dph";

const selectClass =
  "border-input bg-card focus-visible:border-foreground h-10 w-full rounded-none border px-3 text-base outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--foreground)]";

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

export function CustomerSection({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("Invoice.customer");
  const locale = useLocale();
  const { customer, supplier } = invoice;
  const choice = customerChoice(customer);
  const business = customer.kind === "business";
  const domestic = supplier.country;
  const abroad = isCrossBorder(invoice);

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
          onChange={(next) => updateCustomer(customerFor(next, customer))}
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
            {foreignCountries(locale).map(({ code, name }) => (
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
