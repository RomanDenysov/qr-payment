"use client";

import { IconX } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input, inputVariants } from "@/components/ui/input";
import type { OptionalFieldKey } from "@/features/payment/optional-fields";
import { OPTIONAL_FIELDS } from "@/features/payment/optional-fields";
import type { DraftField } from "../draft";
import type { PaymentFormData } from "../schema";
import type { Periodicity } from "../standing-order";
import {
  hasPaymentDay,
  isWeekdayPeriodicity,
  PERIODICITIES,
} from "../standing-order";
import type { FieldErrors } from "../use-draft-status";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function errorList(message: string | undefined) {
  return message ? [{ message }] : undefined;
}

/** An opted-in field with the button that takes it out of the form again. */
function Removable({
  children,
  inline = false,
  label,
  onRemove,
}: {
  children: ReactNode;
  /** The control sits on the first line (a checkbox), not under a label. */
  inline?: boolean;
  label: string;
  onRemove: () => void;
}) {
  const t = useTranslations("PaymentForm");
  return (
    <div
      className={inline ? "flex items-center gap-2" : "flex items-start gap-2"}
    >
      <div className="min-w-0 grow">{children}</div>
      <Button
        aria-label={t("removeField", { field: label })}
        className={inline ? "size-10" : "mt-7 size-10"}
        onClick={onRemove}
        size="icon"
        type="button"
        variant="outline"
      >
        <IconX />
      </Button>
    </div>
  );
}

interface FieldBinding {
  errors: FieldErrors;
  onBlur: (field: DraftField) => void;
  onChange: <K extends DraftField>(field: K, value: PaymentFormData[K]) => void;
  values: PaymentFormData;
}

/** Periodicity, payment day and end date of a PAY by square standing order.
 * The first payment date is the due date field, relabelled by the form. */
function StandingOrderFields({
  errors,
  onBlur,
  onChange,
  onChangeMany,
  values,
}: FieldBinding & {
  onChangeMany: (fields: Partial<PaymentFormData>) => void;
}) {
  const t = useTranslations("PaymentForm");
  const periodicity = values.periodicity || "monthly";
  const day = values.standingOrderDay ?? "";

  // A day of month means nothing as a weekday and the other way round.
  const handlePeriodicityChange = (next: Periodicity) => {
    if (isWeekdayPeriodicity(next) === isWeekdayPeriodicity(periodicity)) {
      onChange("periodicity", next);
    } else {
      onChangeMany({ periodicity: next, standingOrderDay: "" });
    }
  };

  return (
    <>
      <Field>
        <FieldLabel htmlFor="opt-periodicity">{t("periodicity")}</FieldLabel>
        <FieldContent>
          <select
            className={inputVariants()}
            id="opt-periodicity"
            name="periodicity"
            onChange={(event) =>
              handlePeriodicityChange(event.target.value as Periodicity)
            }
            value={periodicity}
          >
            {PERIODICITIES.map((p) => (
              <option key={p} value={p}>
                {t(`periodicityOption.${p}`)}
              </option>
            ))}
          </select>
        </FieldContent>
      </Field>

      {hasPaymentDay(periodicity) ? (
        <Field>
          <FieldLabel htmlFor="opt-standingOrderDay">
            {isWeekdayPeriodicity(periodicity)
              ? t("standingOrderWeekday")
              : t("standingOrderDay")}
          </FieldLabel>
          <FieldContent>
            {isWeekdayPeriodicity(periodicity) ? (
              <select
                className={inputVariants()}
                id="opt-standingOrderDay"
                name="standingOrderDay"
                onChange={(event) =>
                  onChange("standingOrderDay", event.target.value)
                }
                value={day}
              >
                <option value="">{t("standingOrderDayAny")}</option>
                {WEEKDAYS.map((d) => (
                  <option key={d} value={String(d)}>
                    {t(`weekday.${d}`)}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                aria-invalid={Boolean(errors.standingOrderDay) || undefined}
                id="opt-standingOrderDay"
                inputMode="numeric"
                maxLength={2}
                name="standingOrderDay"
                onBlur={() => onBlur("standingOrderDay")}
                onChange={(event) =>
                  onChange("standingOrderDay", event.target.value)
                }
                placeholder={t("standingOrderDayPlaceholder")}
                value={day}
              />
            )}
            <FieldError errors={errorList(errors.standingOrderDay)} />
          </FieldContent>
        </Field>
      ) : null}

      <Field>
        <FieldLabel htmlFor="opt-standingOrderLastDate">
          {t("standingOrderLastDate")}
        </FieldLabel>
        <FieldContent>
          <Input
            aria-invalid={Boolean(errors.standingOrderLastDate) || undefined}
            id="opt-standingOrderLastDate"
            name="standingOrderLastDate"
            onBlur={() => onBlur("standingOrderLastDate")}
            onChange={(event) =>
              onChange("standingOrderLastDate", event.target.value)
            }
            type="date"
            value={values.standingOrderLastDate ?? ""}
          />
          <FieldError errors={errorList(errors.standingOrderLastDate)} />
        </FieldContent>
      </Field>
    </>
  );
}

interface OptionalFieldsProps extends FieldBinding {
  /** The due date doubles as the first payment date of a standing order. */
  isStandingOrder?: boolean;
  keys: OptionalFieldKey[];
  onChangeMany: (fields: Partial<PaymentFormData>) => void;
  onRemove: (key: OptionalFieldKey) => void;
}

/** Renders the opted-in optional fields of the current format, each with a remove button. */
export function OptionalFields({
  errors,
  keys,
  isStandingOrder = false,
  onBlur,
  onChange,
  onChangeMany,
  onRemove,
  values,
}: OptionalFieldsProps) {
  const t = useTranslations("PaymentForm");

  if (keys.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-8">
      {keys.map((key) => {
        const config = OPTIONAL_FIELDS[key];
        const id = `opt-${key}`;
        const label = t(config.labelKey);
        const remove = () => onRemove(key);

        if (config.inputType === "standingOrder") {
          return (
            <fieldset className="flex flex-col gap-4" key={key}>
              <div className="flex items-center justify-between gap-2">
                <legend className="text-sm font-medium">{label}</legend>
                <Button
                  aria-label={t("removeField", { field: label })}
                  className="size-10"
                  onClick={remove}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <IconX />
                </Button>
              </div>
              <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2">
                <StandingOrderFields
                  errors={errors}
                  onBlur={onBlur}
                  onChange={onChange}
                  onChangeMany={onChangeMany}
                  values={values}
                />
              </div>
            </fieldset>
          );
        }

        if (config.inputType === "checkbox") {
          return (
            <Removable inline key={key} label={label} onRemove={remove}>
              <Field orientation="horizontal">
                <Checkbox
                  checked={values[key] === true}
                  id={id}
                  onCheckedChange={(checked) => onChange(key, checked === true)}
                />
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
              </Field>
            </Removable>
          );
        }

        const error = errors[key];
        const labelKey =
          key === "paymentDueDate" && isStandingOrder
            ? "firstPaymentDate"
            : config.labelKey;
        return (
          <Removable key={key} label={label} onRemove={remove}>
            <Field>
              <FieldLabel htmlFor={id}>{t(labelKey)}</FieldLabel>
              <FieldContent>
                <Input
                  aria-invalid={Boolean(error) || undefined}
                  id={id}
                  inputMode={config.inputMode}
                  maxLength={config.maxLength}
                  name={key}
                  onBlur={() => onBlur(key)}
                  onChange={(event) => onChange(key, event.target.value)}
                  placeholder={
                    config.placeholderKey ? t(config.placeholderKey) : undefined
                  }
                  type={config.inputType}
                  value={String(values[key] ?? "")}
                />
                <FieldError errors={errorList(error)} />
              </FieldContent>
            </Field>
          </Removable>
        );
      })}
    </div>
  );
}
