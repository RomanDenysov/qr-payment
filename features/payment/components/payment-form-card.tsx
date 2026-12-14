"use client";
// react-hook-form re-attaches inputs by calling register() on every render.
// The React Compiler caches those calls, so after reset() the text inputs stay
// detached and edits never reach the form state.
"use no memo";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  IconCheck,
  IconLoader3,
  IconQrcode,
  IconTrash,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { FieldErrors } from "react-hook-form";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import type { PaymentFormat } from "../format";
import { FORMAT_LABELS, SELECT_FORMAT_EVENT } from "../format";
import type { OptionalFieldKey } from "../optional-fields";
import { OPTIONAL_FIELDS, OPTIONAL_FIELDS_BY_FORMAT } from "../optional-fields";
import {
  useEnabledOptionalFields,
  useOptionalFieldsActions,
} from "../optional-fields-store";
import type { PaymentFormData, PaymentRecord } from "../schema";
import { createPaymentFormSchema } from "../schema";
import {
  hasStoredPreferences,
  useCurrentPayment,
  usePaymentActions,
  usePreferredCurrency,
  usePreferredFormat,
} from "../store";
import { usePaymentGenerator } from "../use-payment-generator";
import { FormatExtrasMenu } from "./format-extras-menu";
import { OptionalFields } from "./optional-fields";

function BicField({
  register,
  errors,
  t,
}: {
  register: ReturnType<typeof useForm<PaymentFormData>>["register"];
  errors: ReturnType<typeof useForm<PaymentFormData>>["formState"]["errors"];
  t: ReturnType<typeof useTranslations<"PaymentForm">>;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="bic">{t("bic")}</FieldLabel>
      <FieldContent>
        <Input
          {...register("bic")}
          id="bic"
          maxLength={11}
          placeholder={t("bicPlaceholder")}
        />
        <FieldError errors={errors.bic ? [errors.bic] : undefined} />
      </FieldContent>
    </Field>
  );
}

/**
 * Payee name. Required for PAY by square and EPC, where the payer's bank
 * verifies it against the IBAN; optional for SPAYD.
 */
function RecipientField({
  register,
  errors,
  t,
  required,
}: {
  register: ReturnType<typeof useForm<PaymentFormData>>["register"];
  errors: ReturnType<typeof useForm<PaymentFormData>>["formState"]["errors"];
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
          {...register("recipientName")}
          id="recipient"
          maxLength={70}
          placeholder={t("recipientNamePlaceholder")}
        />
        {required ? (
          <FieldDescription>{t("recipientNameHint")}</FieldDescription>
        ) : null}
        <FieldError
          errors={errors.recipientName ? [errors.recipientName] : undefined}
        />
      </FieldContent>
    </Field>
  );
}

function SymbolFields({
  register,
  errors,
  t,
}: {
  register: ReturnType<typeof useForm<PaymentFormData>>["register"];
  errors: ReturnType<typeof useForm<PaymentFormData>>["formState"]["errors"];
  t: ReturnType<typeof useTranslations<"PaymentForm">>;
}) {
  return (
    <div className="grid grid-cols-3 gap-4">
      <Field>
        <FieldLabel htmlFor="vs">{t("vs")}</FieldLabel>
        <FieldContent>
          <Input
            {...register("variableSymbol")}
            id="vs"
            inputMode="numeric"
            maxLength={10}
            placeholder="1234567890"
          />
          <FieldError
            errors={errors.variableSymbol ? [errors.variableSymbol] : undefined}
          />
        </FieldContent>
      </Field>

      <Field>
        <FieldLabel htmlFor="ss">{t("ss")}</FieldLabel>
        <FieldContent>
          <Input
            {...register("specificSymbol")}
            id="ss"
            inputMode="numeric"
            maxLength={10}
            placeholder="1234567890"
          />
          <FieldError
            errors={errors.specificSymbol ? [errors.specificSymbol] : undefined}
          />
        </FieldContent>
      </Field>

      <Field>
        <FieldLabel htmlFor="ks">{t("ks")}</FieldLabel>
        <FieldContent>
          <Input
            {...register("constantSymbol")}
            id="ks"
            inputMode="numeric"
            maxLength={4}
            placeholder="0308"
          />
          <FieldError
            errors={errors.constantSymbol ? [errors.constantSymbol] : undefined}
          />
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

const defaultValues: PaymentFormData = {
  format: "bysquare",
  currency: "EUR",
  iban: "",
  amount: 0,
  variableSymbol: "",
  specificSymbol: "",
  constantSymbol: "",
  recipientName: "",
  paymentNote: "",
  bic: "",
  paymentDueDate: "",
  invoiceId: "",
  spaydReference: "",
  purposeCode: "",
  instantPayment: false,
  periodicity: "",
  standingOrderDay: "",
  standingOrderLastDate: "",
};

/** Text fields copied over when a payment is picked from history. */
const HISTORY_TEXT_FIELDS = [
  "recipientName",
  "variableSymbol",
  "specificSymbol",
  "constantSymbol",
  "paymentNote",
  "bic",
  "paymentDueDate",
  "invoiceId",
  "spaydReference",
  "purposeCode",
  "standingOrderDay",
  "standingOrderLastDate",
] as const satisfies (keyof PaymentFormData)[];

/** `next` is `previous` with only a freshly rendered QR added. */
function isQrAttachedTo(previous: PaymentRecord, next: PaymentRecord): boolean {
  if (previous.qrDataUrl || !next.qrDataUrl || previous.id !== next.id) {
    return false;
  }
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  keys.delete("qrDataUrl");
  return [...keys].every(
    (key) =>
      previous[key as keyof PaymentRecord] === next[key as keyof PaymentRecord]
  );
}

export function PaymentFormCard() {
  const { generate, isPending } = usePaymentGenerator();
  const currentPayment = useCurrentPayment();
  const storedFormat = usePreferredFormat();
  const storedCurrency = usePreferredCurrency();
  const { setPreferredFormat, setPreferredCurrency } = usePaymentActions();
  const locale = useLocale();
  const t = useTranslations("PaymentForm");
  const tv = useTranslations("Validation");
  const schema = useMemo(() => createPaymentFormSchema(tv), [tv]);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    control,
    reset,
    formState: { errors },
  } = useForm<PaymentFormData>({
    defaultValues: {
      ...defaultValues,
      format: storedFormat,
      currency: storedCurrency ?? "EUR",
    },
    resolver: zodResolver(schema),
    mode: "onBlur",
  });

  const format = watch("format");
  const currency = watch("currency");
  const iban = watch("iban");
  const detectedBank = useMemo(() => detectBank(iban), [iban]);

  // Optional fields: visible when opted in (persisted per format) or when they
  // already hold a value (e.g. filled from history). The persisted choice is
  // applied after mount so server and first client render match.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const activeFormat = format ?? "bysquare";
  const enabledExtras = useEnabledOptionalFields(activeFormat);
  const { enable, disable } = useOptionalFieldsActions();
  const extraKeys = OPTIONAL_FIELDS_BY_FORMAT[activeFormat];
  const extraValues = useWatch({ control, name: extraKeys });
  const isExtraVisible = (key: OptionalFieldKey) =>
    (mounted && enabledExtras.includes(key)) ||
    Boolean(extraValues[extraKeys.indexOf(key)]);
  const visibleExtras = extraKeys.filter(isExtraVisible);

  // A shown standing order group always has a periodicity, so the select never
  // displays one value while the form holds none (after opting in, Clear or a
  // reload with the group still opted in).
  const isStandingOrder = visibleExtras.includes("periodicity");
  const periodicity = watch("periodicity");
  useEffect(() => {
    if (isStandingOrder && !periodicity) {
      setValue("periodicity", "monthly");
    }
  }, [isStandingOrder, periodicity, setValue]);

  const toggleExtra = (key: OptionalFieldKey) => {
    const visible = isExtraVisible(key);
    const { inputType } = OPTIONAL_FIELDS[key];
    if (visible) {
      disable(activeFormat, key);
      setValue(key, inputType === "checkbox" ? false : "");
      if (inputType === "standingOrder") {
        setValue("standingOrderDay", "");
        setValue("standingOrderLastDate", "");
      }
    } else {
      enable(activeFormat, key);
      if (inputType === "checkbox") {
        setValue(key, true);
      }
    }
    track("optional_field_toggled", {
      format: activeFormat,
      field: key,
      enabled: !visible,
    });
  };

  // Format requested by /?format=, kept until the user picks one themselves so
  // restoring the saved payment below does not overwrite it.
  const urlFormat = useRef<PaymentFormat | null>(null);

  const applyFormat = (newFormat: PaymentFormat) => {
    urlFormat.current = null;
    setValue("format", newFormat);
    setPreferredFormat(newFormat);
    if (newFormat === "epc") {
      setValue("currency", "EUR");
    } else if (newFormat === "spayd") {
      setValue("currency", "CZK");
      setPreferredCurrency("CZK");
    }
  };

  const handleFormatChange = (newFormat: PaymentFormat) => {
    applyFormat(newFormat);
    track("format_selected", { format: newFormat });
  };

  // Format tiles further down the homepage switch the format from outside.
  // They track their own click, so this path skips `format_selected`.
  const onExternalFormat = useEffectEvent((event: Event) => {
    applyFormat((event as CustomEvent<PaymentFormat>).detail);
  });
  useEffect(() => {
    window.addEventListener(SELECT_FORMAT_EVENT, onExternalFormat);
    return () =>
      window.removeEventListener(SELECT_FORMAT_EVENT, onExternalFormat);
  }, []);

  // Landing pages link to /?format=epc. Read on mount from window.location:
  // useSearchParams() would opt the homepage out of prerendering.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("format");
    if (requested && requested in FORMAT_LABELS) {
      urlFormat.current = requested as PaymentFormat;
      setValue("format", urlFormat.current);
      if (requested === "epc") {
        setValue("currency", "EUR");
      }
    }
  }, [setValue]);

  // The last payment the form was filled from, so a QR attached to it later
  // (useRestoreQr) does not reset the form and wipe what was typed meanwhile.
  const filledFrom = useRef<PaymentRecord | null>(null);
  useEffect(() => {
    if (!currentPayment) {
      return;
    }
    const previous = filledFrom.current;
    filledFrom.current = currentPayment;
    if (previous && isQrAttachedTo(previous, currentPayment)) {
      return;
    }
    // Record metadata is dropped; fields an older record lacks keep defaults.
    const { id, createdAt, qrDataUrl, name, ...formData } = currentPayment;
    const requested = urlFormat.current;
    reset({
      ...defaultValues,
      ...formData,
      ...(requested && { format: requested }),
      ...(requested === "epc" && { currency: "EUR" as const }),
    });
    if (requested) {
      return;
    }
    setPreferredFormat(currentPayment.format ?? "bysquare");
    setPreferredCurrency(currentPayment.currency ?? "EUR");
  }, [currentPayment, reset, setPreferredFormat, setPreferredCurrency]);

  // Set locale defaults for first-time Czech users
  useEffect(() => {
    if (locale !== "cs") {
      return;
    }
    if (hasStoredPreferences()) {
      return;
    }
    setValue("format", "spayd");
    setValue("currency", "CZK");
    setPreferredFormat("spayd");
    setPreferredCurrency("CZK");
  }, [locale, setValue, setPreferredFormat, setPreferredCurrency]);

  // Which fields stop a generation, e.g. "iban,recipientName". Analytics only
  // gets field names and the format, never the values.
  const trackValidationFailed = (invalid: FieldErrors<PaymentFormData>) => {
    track("qr_validation_failed", {
      format: activeFormat,
      fields: Object.keys(invalid).sort().join(","),
    });
  };

  const handleClear = () => {
    reset({ ...defaultValues, format });
  };

  const handleSelectFromHistory = (payment: PaymentRecord) => {
    urlFormat.current = null;
    setValue("format", payment.format ?? "bysquare");
    setValue("currency", payment.currency ?? "EUR");
    for (const key of HISTORY_TEXT_FIELDS) {
      setValue(key, payment[key] || "");
    }
    setValue("instantPayment", payment.instantPayment ?? false);
    setValue("periodicity", payment.periodicity || "");
    setPreferredFormat(payment.format ?? "bysquare");
    setPreferredCurrency(payment.currency ?? "EUR");
    // amount is not filled — usually the amount is different
  };

  return (
    <Card className="py-0">
      <SegmentedControl
        className="h-10"
        onChange={handleFormatChange}
        options={FORMAT_OPTIONS}
        value={format ?? "bysquare"}
      />
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{t(`formatDescription.${activeFormat}`)}</CardTitle>
          <FormatExtrasMenu
            format={activeFormat}
            isVisible={isExtraVisible}
            onToggle={toggleExtra}
          />
        </div>
      </CardHeader>

      <form
        className="flex h-full flex-col"
        onSubmit={handleSubmit(generate, trackValidationFailed)}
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

                <Controller
                  control={control}
                  name="iban"
                  render={({ field, fieldState }) => (
                    <IBANAutocomplete
                      hasError={!!fieldState.error}
                      id="iban"
                      isValid={!!detectedBank}
                      onChange={field.onChange}
                      onSelectPayment={handleSelectFromHistory}
                      value={field.value}
                    />
                  )}
                />
                <FieldError errors={errors.iban ? [errors.iban] : undefined} />
              </Field>

              <Field className="shrink">
                <FieldLabel htmlFor="amount">{t("amount")}</FieldLabel>
                <FieldContent>
                  <div className="flex items-stretch">
                    <div className="w-fit">
                      <Controller
                        control={control}
                        name="amount"
                        render={({ field }) => (
                          <CurrencyInput
                            currency={currency ?? "EUR"}
                            id="amount"
                            onChange={field.onChange}
                            placeholder={t("amountPlaceholder")}
                            value={field.value}
                          />
                        )}
                      />
                    </div>
                    {format === "epc" ? null : (
                      <SegmentedControl
                        className="h-auto border-y border-r"
                        onChange={(val) => {
                          setValue("currency", val as "EUR" | "CZK");
                          setPreferredCurrency(val as "EUR" | "CZK");
                        }}
                        options={CURRENCY_OPTIONS}
                        value={currency ?? "EUR"}
                      />
                    )}
                  </div>
                  <FieldError
                    errors={errors.amount ? [errors.amount] : undefined}
                  />
                </FieldContent>
              </Field>
            </div>
            {format === "epc" ? (
              <BicField errors={errors} register={register} t={t} />
            ) : (
              <SymbolFields errors={errors} register={register} t={t} />
            )}

            <RecipientField
              errors={errors}
              register={register}
              required={activeFormat !== "spayd"}
              t={t}
            />

            <Field>
              <FieldLabel htmlFor="note">
                {format === "epc" ? t("paymentReference") : t("note")}
              </FieldLabel>
              <FieldContent>
                <Textarea
                  {...register("paymentNote")}
                  id="note"
                  maxLength={140}
                  placeholder={
                    format === "epc"
                      ? t("paymentReferencePlaceholder")
                      : t("notePlaceholder")
                  }
                  rows={3}
                />
                <FieldError
                  errors={errors.paymentNote ? [errors.paymentNote] : undefined}
                />
              </FieldContent>
            </Field>

            <OptionalFields
              control={control}
              isStandingOrder={isStandingOrder}
              keys={visibleExtras}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-auto shrink-0 p-0">
          <Button
            className="h-12 w-full flex-1 sm:flex-initial"
            onClick={handleClear}
            type="button"
            variant="ghost"
          >
            <IconTrash />
            {t("clear")}
          </Button>
          <Button
            className="h-12 w-full flex-1 sm:flex-initial"
            disabled={isPending}
            type="submit"
          >
            {isPending ? (
              <IconLoader3 className="animate-spin" />
            ) : (
              <IconQrcode />
            )}
            {t("generate")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
