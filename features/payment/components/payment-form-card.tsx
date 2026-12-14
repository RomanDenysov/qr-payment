"use client";

import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconEraser,
  IconPlus,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import type { ChangeEvent } from "react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { CurrencyInput } from "@/components/currency-input";
import { IBANAutocomplete } from "@/components/iban-autocomplete";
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
import { detectBank } from "@/lib/iban-bank";
import { cn } from "@/lib/utils";
import type { DraftField } from "../draft";
import { formatForIban, SUGGESTION_FIELDS, toPaymentData } from "../draft";
import {
  useDraft,
  useDraftActions,
  useDraftData,
  useDraftReady,
} from "../draft-store";
import type { PaymentFormat } from "../format";
import { FORMAT_LABELS, SELECT_FORMAT_EVENT } from "../format";
import type { OptionalFieldKey } from "../optional-fields";
import { OPTIONAL_FIELDS, OPTIONAL_FIELDS_BY_FORMAT } from "../optional-fields";
import {
  useEnabledOptionalFields,
  useOptionalFieldsActions,
} from "../optional-fields-store";
import type { PaymentFormData, PaymentRecord } from "../schema";
import { hasStoredPreferences } from "../store";
import { useUndo, withoutUndo } from "../undo";
import { useDraftStatus } from "../use-draft-status";
import { OptionalFields } from "./optional-fields";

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

function errorList(message: string | undefined) {
  return message ? [{ message }] : undefined;
}

const FORMATS: PaymentFormat[] = ["bysquare", "spayd", "epc"];

const CURRENCY_OPTIONS: { value: "EUR" | "CZK"; label: string }[] = [
  { value: "EUR", label: "EUR" },
  { value: "CZK", label: "CZK" },
];

/**
 * The format follows the IBAN's country until the user picks one; the line
 * under the IBAN says which and why, and opens the three choices.
 */
function FormatLine({
  chosen,
  format,
  iban,
  onChoose,
}: {
  chosen: boolean;
  format: PaymentFormat;
  iban: string;
  onChoose: (format: PaymentFormat) => void;
}) {
  const t = useTranslations("PaymentForm.format");
  const [open, setOpen] = useState(false);
  const fromIban = !chosen && formatForIban(iban) === format;
  const country = iban.replace(/\s/gu, "").slice(0, 2).toUpperCase();

  return (
    <div className="flex flex-col gap-1">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
        <span>
          {t("label")}{" "}
          <b className="text-foreground font-medium">{FORMAT_LABELS[format]}</b>
          {fromIban ? ` ${t("fromIban", { country })}` : null}
          {chosen ? ` ${t("chosen")}` : null}
        </span>
        <button
          aria-controls="format-choices"
          aria-expanded={open}
          className="text-link hover:text-foreground underline underline-offset-2"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {t("change")}
        </button>
      </div>
      {open ? (
        <fieldset
          className="border-input bg-card mt-1 grid grid-cols-3 border"
          id="format-choices"
        >
          <legend className="sr-only">{t("group")}</legend>
          {FORMATS.map((option) => {
            const on = option === format;
            return (
              <label
                className={cn(
                  "has-focus-visible:outline-ring flex h-12 cursor-pointer flex-col items-center justify-center transition-[box-shadow,color] duration-200 ease-out has-focus-visible:outline-2 has-focus-visible:-outline-offset-2",
                  on && "text-link shadow-[inset_0_-2px_0_var(--link)]"
                )}
                key={option}
              >
                <input
                  checked={on}
                  className="sr-only"
                  name="format"
                  onChange={() => onChoose(option)}
                  type="radio"
                  value={option}
                />
                <span className="text-sm font-semibold">
                  {FORMAT_LABELS[option]}
                </span>
                <span className="text-muted-foreground text-xs">
                  {t(`sub.${option}`)}
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}
    </div>
  );
}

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

/** Fields of the IBAN suggestion a user picks, the amount aside. */
function suggestionFields(payment: PaymentRecord): Partial<PaymentFormData> {
  const data = toPaymentData(payment);
  return Object.fromEntries(
    SUGGESTION_FIELDS.map((field) => [field, data[field]])
  ) as Partial<PaymentFormData>;
}

/**
 * The payment form edits the draft directly: every keystroke goes to the
 * draft store, which the QR preview, the studio and IndexedDB read. There is
 * no submit; the QR follows the draft.
 */
export function PaymentFormCard() {
  const data = useDraftData();
  const ready = useDraftReady();
  const draft = useDraft();
  const {
    chooseFormat,
    clear,
    setField,
    setFields,
    setFormat,
    setIban,
    touch,
  } = useDraftActions();
  const { visibleErrors: errors } = useDraftStatus();
  const { canRedo, canUndo, redo, undo } = useUndo();
  const locale = useLocale();
  const t = useTranslations("PaymentForm");
  const tUndo = useTranslations("Undo");

  const { format } = data;
  const currency = data.currency ?? "EUR";
  const detectedBank = useMemo(() => detectBank(data.iban), [data.iban]);

  const bind: BindText = (field) => ({
    "aria-invalid": errors[field] ? true : undefined,
    onBlur: () => touch(field),
    onChange: (event) => setField(field, event.target.value),
    value: data[field] ?? "",
  });

  // Optional fields: visible when opted in (persisted per format) or when they
  // already hold a value (e.g. filled from history). The persisted choice is
  // applied after mount so server and first client render match.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const enabledExtras = useEnabledOptionalFields(format);
  const { enable, disable } = useOptionalFieldsActions();
  const extraKeys = OPTIONAL_FIELDS_BY_FORMAT[format];
  const isExtraVisible = (key: OptionalFieldKey) =>
    (mounted && enabledExtras.includes(key)) || Boolean(data[key]);
  const visibleExtras = extraKeys.filter(isExtraVisible);

  // A shown standing order group always has a periodicity, so the select never
  // displays one value while the draft holds none (after opting in, Clear or a
  // reload with the group still opted in).
  const isStandingOrder = visibleExtras.includes("periodicity");
  // Waits for the saved draft: an edit before it is back would win over it.
  useEffect(() => {
    if (ready && isStandingOrder && !data.periodicity) {
      withoutUndo(() => setField("periodicity", "monthly"));
    }
  }, [ready, isStandingOrder, data.periodicity, setField]);

  const toggleExtra = (key: OptionalFieldKey) => {
    const visible = isExtraVisible(key);
    const { inputType } = OPTIONAL_FIELDS[key];
    if (visible) {
      disable(format, key);
      setFields({
        [key]: inputType === "checkbox" ? false : "",
        ...(inputType === "standingOrder" && {
          standingOrderDay: "",
          standingOrderLastDate: "",
        }),
      });
    } else {
      enable(format, key);
      if (inputType === "checkbox") {
        setField(key, true);
      }
    }
    track("optional_field_toggled", {
      format,
      field: key,
      enabled: !visible,
    });
  };

  const handleFormatChange = (next: PaymentFormat) => {
    chooseFormat(next);
    track("format_selected", { format: next });
  };

  // Format tiles further down the homepage switch the format from outside.
  // They track their own click, so this path skips `format_selected`.
  const onExternalFormat = useEffectEvent((event: Event) => {
    chooseFormat((event as CustomEvent<PaymentFormat>).detail);
  });
  useEffect(() => {
    window.addEventListener(SELECT_FORMAT_EVENT, onExternalFormat);
    return () =>
      window.removeEventListener(SELECT_FORMAT_EVENT, onExternalFormat);
  }, []);

  // Once the saved draft is back: Czech first-time defaults, then the format a
  // landing page asked for with /?format=epc (read from window.location, since
  // useSearchParams() would opt the homepage out of prerendering). Neither is
  // a step the user could undo.
  const appliedEntryDefaults = useRef(false);
  useEffect(() => {
    if (!ready || appliedEntryDefaults.current) {
      return;
    }
    appliedEntryDefaults.current = true;
    const requested = new URLSearchParams(window.location.search).get("format");
    withoutUndo(() => {
      if (locale === "cs" && !hasStoredPreferences()) {
        setFormat("spayd");
      }
      // A link's format is for this visit; the user's own choice stays saved.
      if (requested && requested in FORMAT_LABELS) {
        chooseFormat(requested as PaymentFormat, false);
      }
    });
  }, [ready, locale, chooseFormat, setFormat]);

  // Which filled fields show an error, e.g. "iban,variableSymbol". Empty
  // required fields are left out: a user tabbing past them has not failed
  // anything yet. Analytics only gets field names and the format, never the
  // values.
  const shownErrorFields = (Object.keys(errors) as DraftField[])
    .filter((field) => Boolean(data[field]))
    .sort()
    .join(",");
  const reportedErrors = useRef(new Set<string>());
  useEffect(() => {
    if (!shownErrorFields || reportedErrors.current.has(shownErrorFields)) {
      return;
    }
    reportedErrors.current.add(shownErrorFields);
    track("qr_validation_failed", { format, fields: shownErrorFields });
  }, [shownErrorFields, format]);

  const handleSelectSuggestion = (payment: PaymentRecord) => {
    setFields(suggestionFields(payment));
  };

  const extraLabel = (key: OptionalFieldKey) =>
    t(OPTIONAL_FIELDS[key].labelKey);
  const hiddenExtras = extraKeys.filter((key) => !isExtraVisible(key));

  return (
    <form
      className="flex min-w-0 flex-col gap-6"
      onSubmit={(event) => event.preventDefault()}
    >
      <Field>
        <FieldLabel htmlFor="iban">{t("ibanOrAccount")}</FieldLabel>
        <div className="relative">
          <IBANAutocomplete
            className={detectedBank ? "pr-36" : undefined}
            hasError={Boolean(errors.iban)}
            id="iban"
            isValid={Boolean(detectedBank)}
            onBlur={() => touch("iban")}
            onChange={setIban}
            onSelectPayment={handleSelectSuggestion}
            value={data.iban}
          />
          {detectedBank ? (
            <output
              aria-label={t("bankDetected", { name: detectedBank.name })}
              className="fade-in-0 animate-in text-success pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1 text-xs duration-200"
            >
              <IconCheck aria-hidden className="size-3.5 shrink-0" />
              <span aria-hidden className="max-w-28 truncate">
                {detectedBank.name}
              </span>
            </output>
          ) : null}
        </div>
        <FieldError errors={errorList(errors.iban)} />
        <FormatLine
          chosen={Boolean(draft.formatChosen)}
          format={format}
          iban={data.iban}
          onChoose={handleFormatChange}
        />
      </Field>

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

      <div className="grid gap-4 sm:grid-cols-2">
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
        <div className="flex flex-col gap-2">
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
                {extraLabel(key)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <Button
          className="text-muted-foreground -ml-2.5"
          onClick={clear}
          type="button"
          variant="ghost"
        >
          <IconEraser />
          {t("clearForm")}
        </Button>
        <div className="flex items-center gap-1">
          <span className="text-muted-foreground mr-2 hidden text-xs sm:inline">
            {t("draftHint")}
          </span>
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
