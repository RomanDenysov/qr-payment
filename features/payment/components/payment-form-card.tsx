"use client";

import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconTrash,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import type { ChangeEvent } from "react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { CurrencyInput } from "@/components/currency-input";
import { IBANAutocomplete } from "@/components/iban-autocomplete";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { detectBank } from "@/lib/iban-bank";
import type { DraftField } from "../draft";
import { SUGGESTION_FIELDS, toPaymentData } from "../draft";
import { useDraftActions, useDraftData, useDraftReady } from "../draft-store";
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
import type { FieldErrors } from "../use-draft-status";
import { useDraftStatus } from "../use-draft-status";
import { FormatExtrasMenu } from "./format-extras-menu";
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

function BicField({
  bind,
  errors,
  t,
}: {
  bind: BindText;
  errors: FieldErrors;
  t: ReturnType<typeof useTranslations<"PaymentForm">>;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="bic">{t("bic")}</FieldLabel>
      <FieldContent>
        <Input
          {...bind("bic")}
          id="bic"
          maxLength={11}
          placeholder={t("bicPlaceholder")}
        />
        <FieldError errors={errorList(errors.bic)} />
      </FieldContent>
    </Field>
  );
}

/**
 * Payee name. Required for PAY by square and EPC, where the payer's bank
 * verifies it against the IBAN; optional for SPAYD.
 */
function RecipientField({
  bind,
  errors,
  t,
  required,
}: {
  bind: BindText;
  errors: FieldErrors;
  t: ReturnType<typeof useTranslations<"PaymentForm">>;
  required: boolean;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="recipient">
        {required ? t("recipientNameRequired") : t("recipientName")}
      </FieldLabel>
      <FieldContent>
        <Input
          {...bind("recipientName")}
          id="recipient"
          maxLength={70}
          placeholder={t("recipientNamePlaceholder")}
        />
        {required ? (
          <FieldDescription>{t("recipientNameHint")}</FieldDescription>
        ) : null}
        <FieldError errors={errorList(errors.recipientName)} />
      </FieldContent>
    </Field>
  );
}

function SymbolFields({
  bind,
  errors,
  t,
}: {
  bind: BindText;
  errors: FieldErrors;
  t: ReturnType<typeof useTranslations<"PaymentForm">>;
}) {
  return (
    <div className="grid grid-cols-3 gap-4">
      <Field>
        <FieldLabel htmlFor="vs">{t("vs")}</FieldLabel>
        <FieldContent>
          <Input
            {...bind("variableSymbol")}
            id="vs"
            inputMode="numeric"
            maxLength={10}
            placeholder="1234567890"
          />
          <FieldError errors={errorList(errors.variableSymbol)} />
        </FieldContent>
      </Field>

      <Field>
        <FieldLabel htmlFor="ss">{t("ss")}</FieldLabel>
        <FieldContent>
          <Input
            {...bind("specificSymbol")}
            id="ss"
            inputMode="numeric"
            maxLength={10}
            placeholder="1234567890"
          />
          <FieldError errors={errorList(errors.specificSymbol)} />
        </FieldContent>
      </Field>

      <Field>
        <FieldLabel htmlFor="ks">{t("ks")}</FieldLabel>
        <FieldContent>
          <Input
            {...bind("constantSymbol")}
            id="ks"
            inputMode="numeric"
            maxLength={4}
            placeholder="0308"
          />
          <FieldError errors={errorList(errors.constantSymbol)} />
        </FieldContent>
      </Field>
    </div>
  );
}

const FORMAT_OPTIONS: { value: PaymentFormat; label: string }[] = (
  ["bysquare", "epc", "spayd"] as const
).map((f) => ({
  value: f,
  label: FORMAT_LABELS[f],
}));

const CURRENCY_OPTIONS: { value: "EUR" | "CZK"; label: string }[] = [
  { value: "EUR", label: "EUR" },
  { value: "CZK", label: "CZK" },
];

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
  const { clear, setField, setFields, setFormat, touch } = useDraftActions();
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
    setFormat(next);
    track("format_selected", { format: next });
  };

  // Format tiles further down the homepage switch the format from outside.
  // They track their own click, so this path skips `format_selected`.
  const onExternalFormat = useEffectEvent((event: Event) => {
    setFormat((event as CustomEvent<PaymentFormat>).detail);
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
        setFormat(requested as PaymentFormat, false);
      }
    });
  }, [ready, locale, setFormat]);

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

  return (
    <Card className="py-0">
      <SegmentedControl
        className="h-10"
        onChange={handleFormatChange}
        options={FORMAT_OPTIONS}
        value={format}
      />
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{t(`formatDescription.${format}`)}</CardTitle>
          <FormatExtrasMenu
            format={format}
            isVisible={isExtraVisible}
            onToggle={toggleExtra}
          />
        </div>
      </CardHeader>

      <form
        className="flex h-full flex-col"
        onSubmit={(event) => event.preventDefault()}
      >
        <CardContent className="flex-1 grow border-t py-4">
          <FieldGroup>
            <div className="flex w-full flex-col items-stretch gap-2 sm:flex-row">
              <Field className="grow">
                <FieldLabel className="items-center" htmlFor="iban">
                  <span>{t("ibanRequired")}</span>
                  {detectedBank ? (
                    <output
                      aria-label={t("bankDetected", {
                        name: detectedBank.name,
                      })}
                      className="fade-in-0 slide-in-from-left-1 animate-in text-success ease-out-quad ml-auto inline-flex items-center gap-1 text-xs duration-200"
                    >
                      <IconCheck aria-hidden className="size-3.5 shrink-0" />
                      <span aria-hidden className="font-medium">
                        {detectedBank.name}
                      </span>
                    </output>
                  ) : null}
                </FieldLabel>

                <IBANAutocomplete
                  hasError={Boolean(errors.iban)}
                  id="iban"
                  isValid={Boolean(detectedBank)}
                  onBlur={() => touch("iban")}
                  onChange={(value) => setField("iban", value)}
                  onSelectPayment={handleSelectSuggestion}
                  value={data.iban}
                />
                <FieldError errors={errorList(errors.iban)} />
              </Field>

              <Field className="shrink">
                <FieldLabel htmlFor="amount">{t("amount")}</FieldLabel>
                <FieldContent>
                  <div className="flex items-stretch">
                    <div className="w-fit">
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
                        className="h-auto border-y border-r"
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
            </div>
            {format === "epc" ? (
              <BicField bind={bind} errors={errors} t={t} />
            ) : (
              <SymbolFields bind={bind} errors={errors} t={t} />
            )}

            <RecipientField
              bind={bind}
              errors={errors}
              required={format !== "spayd"}
              t={t}
            />

            <Field>
              <FieldLabel htmlFor="note">
                {format === "epc" ? t("paymentReference") : t("note")}
              </FieldLabel>
              <FieldContent>
                <Textarea
                  {...bind("paymentNote")}
                  id="note"
                  maxLength={140}
                  placeholder={
                    format === "epc"
                      ? t("paymentReferencePlaceholder")
                      : t("notePlaceholder")
                  }
                  rows={3}
                />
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
              values={data}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="divide-border mt-auto shrink-0 divide-x p-0">
          <Button
            className="h-12 flex-1 sm:flex-initial"
            onClick={clear}
            type="button"
            variant="ghost"
          >
            <IconTrash />
            {t("clear")}
          </Button>
          <p className="text-muted-foreground hidden flex-1 px-4 text-xs sm:block">
            {t("draftHint")}
          </p>
          <Button
            aria-label={tUndo("undo")}
            className="h-12 w-12"
            disabled={!canUndo}
            onClick={undo}
            title={tUndo("undoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowBackUp />
          </Button>
          <Button
            aria-label={tUndo("redo")}
            className="h-12 w-12"
            disabled={!canRedo}
            onClick={redo}
            title={tUndo("redoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowForwardUp />
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
