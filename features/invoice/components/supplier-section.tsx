"use client";

import { track } from "@vercel/analytics";
import { friendlyFormatIBAN } from "ibantools";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useDraftActions } from "@/features/payment/draft-store";
import { errorList } from "@/features/payment/form-fields";
import { useDraftStatus } from "@/features/payment/use-draft-status";
import { cn } from "@/lib/utils";
import { supplierComplete, supplierIds } from "../form-rules";
import { currencyForSupplier, emptySupplier } from "../invoice";
import { updateDetails, updateSupplier } from "../invoice-updates";
import type { Supplier, SupplierCountry } from "../types";
import { ChoiceGroup } from "./choice-group";
import { SectionTitle } from "./section-title";

function SupplierSummary({
  onEdit,
  supplier,
}: {
  onEdit: () => void;
  supplier: Supplier;
}) {
  const t = useTranslations("Invoice.supplier");
  const ids = supplierIds(supplier);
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
  const { touch } = useDraftActions();
  const { visibleErrors } = useDraftStatus();
  const czech = supplier.country === "CZ";

  const setCountry = (country: SupplierCountry) => {
    updateSupplier({ country });
    updateDetails({ currency: currencyForSupplier(country) });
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

export function SupplierSection({
  forceOpen,
  supplier,
}: {
  /** An error or a missing detail the user has to see. */
  forceOpen: boolean;
  supplier: Supplier;
}) {
  const t = useTranslations("Invoice.supplier");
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
