"use client";

import { useTranslations } from "next-intl";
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
}

/** Renders the opted-in optional fields of the current format. */
export function OptionalFields({
  errors,
  keys,
  isStandingOrder = false,
  onBlur,
  onChange,
  onChangeMany,
  values,
}: OptionalFieldsProps) {
  const t = useTranslations("PaymentForm");

  if (keys.length === 0) {
    return null;
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {keys.map((key) => {
        const config = OPTIONAL_FIELDS[key];
        const id = `opt-${key}`;

        if (config.inputType === "standingOrder") {
          return (
            <StandingOrderFields
              errors={errors}
              key={key}
              onBlur={onBlur}
              onChange={onChange}
              onChangeMany={onChangeMany}
              values={values}
            />
          );
        }

        if (config.inputType === "checkbox") {
          return (
            <Field className="sm:col-span-2" key={key} orientation="horizontal">
              <Checkbox
                checked={values[key] === true}
                id={id}
                onCheckedChange={(checked) => onChange(key, checked === true)}
              />
              <FieldLabel htmlFor={id}>{t(config.labelKey)}</FieldLabel>
            </Field>
          );
        }

        const error = errors[key];
        const labelKey =
          key === "paymentDueDate" && isStandingOrder
            ? "firstPaymentDate"
            : config.labelKey;
        return (
          <Field key={key}>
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
        );
      })}
    </div>
  );
}
