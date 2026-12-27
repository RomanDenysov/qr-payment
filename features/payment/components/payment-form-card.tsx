"use client";

import { IconEraser, IconPlus } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { ChangeEvent } from "react";
import { CurrencyInput } from "@/components/currency-input";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { DraftField } from "../draft";
import { useDraftActions, useDraftData } from "../draft-store";
import { errorList } from "../form-fields";
import { OPTIONAL_FIELDS } from "../optional-fields";
import { useDraftStatus } from "../use-draft-status";
import { useEntryFormat } from "../use-entry-format";
import { useErrorReport } from "../use-error-report";
import { useOptionalExtras } from "../use-optional-extras";
import { IbanField } from "./iban-field";
import { OptionalFields } from "./optional-fields";
import { UndoButtons } from "./undo-buttons";

type TextField =
  | "variableSymbol"
  | "specificSymbol"
  | "constantSymbol"
  | "recipientName"
  | "paymentNote"
  | "bic";

/** Props that tie a text input to a draft field. */
type BindText = (field: TextField) => {
  "aria-invalid": true | undefined;
  onBlur: () => void;
  onChange: (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  value: string;
};

const CURRENCY_OPTIONS: { value: "EUR" | "CZK"; label: string }[] = [
  { value: "EUR", label: "EUR" },
  { value: "CZK", label: "CZK" },
];

/** "Suma nepovinné": the field name with a quiet note that it can stay empty. */
function OptionalLabel({ htmlFor, label }: { htmlFor: string; label: string }) {
  const t = useTranslations("PaymentForm");
  return (
    <FieldLabel htmlFor={htmlFor}>
      {label}
      <span className="text-muted-foreground font-normal">{t("optional")}</span>
    </FieldLabel>
  );
}

/**
 * The payment form edits the draft directly: every keystroke goes to the
 * draft store, which the QR preview, the studio and IndexedDB read. There is
 * no submit; the QR follows the draft.
 */
export function PaymentFormCard() {
  const data = useDraftData();
  const { clear, setField, setFields, touch } = useDraftActions();
  const { visibleErrors: errors } = useDraftStatus();
  const t = useTranslations("PaymentForm");

  const { format } = data;
  const currency = data.currency ?? "EUR";

  const bind: BindText = (field) => ({
    "aria-invalid": errors[field] ? true : undefined,
    onBlur: () => touch(field),
    onChange: (event) => setField(field, event.target.value),
    value: data[field] ?? "",
  });

  const { hiddenExtras, isStandingOrder, toggleExtra, visibleExtras } =
    useOptionalExtras();
  useEntryFormat();
  useErrorReport(errors);

  return (
    <form
      className="flex min-w-0 flex-col gap-8"
      onSubmit={(event) => event.preventDefault()}
    >
      <IbanField error={errors.iban} />

      <Field>
        {format === "spayd" ? (
          <OptionalLabel htmlFor="recipient" label={t("recipientName")} />
        ) : (
          <FieldLabel htmlFor="recipient">{t("recipientName")}</FieldLabel>
        )}
        <FieldContent>
          <Input {...bind("recipientName")} id="recipient" maxLength={70} />
          {format === "spayd" ? null : (
            <FieldDescription>{t("recipientNameHint")}</FieldDescription>
          )}
          <FieldError errors={errorList(errors.recipientName)} />
        </FieldContent>
      </Field>

      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
        <Field>
          <OptionalLabel htmlFor="amount" label={t("amount")} />
          <FieldContent>
            <div className="flex items-stretch">
              <div className="min-w-0 grow">
                <CurrencyInput
                  currency={currency}
                  id="amount"
                  onChange={(value) => {
                    setField("amount", value);
                    touch("amount");
                  }}
                  placeholder={t("amountPlaceholder")}
                  value={data.amount}
                />
              </div>
              {format === "epc" ? null : (
                <SegmentedControl
                  className="border-input h-auto border-y border-r"
                  onChange={(value) =>
                    setField("currency", value as "EUR" | "CZK")
                  }
                  options={CURRENCY_OPTIONS}
                  value={currency}
                />
              )}
            </div>
            <FieldError errors={errorList(errors.amount)} />
          </FieldContent>
        </Field>
        {format === "epc" ? (
          <Field>
            <OptionalLabel htmlFor="bic" label={t("bic")} />
            <FieldContent>
              <Input
                {...bind("bic")}
                className="font-mono"
                id="bic"
                maxLength={11}
                placeholder={t("bicPlaceholder")}
              />
              <FieldError errors={errorList(errors.bic)} />
            </FieldContent>
          </Field>
        ) : (
          <Field>
            <OptionalLabel htmlFor="vs" label={t("variableSymbol")} />
            <FieldContent>
              <Input
                {...bind("variableSymbol")}
                className="font-mono"
                id="vs"
                inputMode="numeric"
                maxLength={10}
              />
              <FieldError errors={errorList(errors.variableSymbol)} />
            </FieldContent>
          </Field>
        )}
      </div>

      <Field>
        <OptionalLabel
          htmlFor="note"
          label={format === "epc" ? t("paymentReference") : t("message")}
        />
        <FieldContent>
          <Input {...bind("paymentNote")} id="note" maxLength={140} />
          <FieldError errors={errorList(errors.paymentNote)} />
        </FieldContent>
      </Field>

      <OptionalFields
        errors={errors}
        isStandingOrder={isStandingOrder}
        keys={visibleExtras}
        onBlur={(field: DraftField) => touch(field)}
        onChange={setField}
        onChangeMany={setFields}
        onRemove={toggleExtra}
        values={data}
      />

      {hiddenExtras.length > 0 ? (
        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium">{t("moreFields")}</span>
          <div className="flex flex-wrap gap-2">
            {hiddenExtras.map((key) => (
              <Button
                key={key}
                onClick={() => toggleExtra(key)}
                type="button"
                variant="outline"
              >
                <IconPlus />
                {t(OPTIONAL_FIELDS[key].labelKey)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-6">
        <Button
          className="text-muted-foreground -ml-2.5"
          onClick={clear}
          type="button"
          variant="ghost"
        >
          <IconEraser />
          {t("clearForm")}
        </Button>
        <UndoButtons>
          <span className="text-muted-foreground mr-2 hidden text-xs sm:inline">
            {t("draftHint")}
          </span>
        </UndoButtons>
      </div>
    </form>
  );
}
