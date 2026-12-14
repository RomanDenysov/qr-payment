"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { PaymentFormat } from "../format";
import { FORMAT_LABELS } from "../format";

const FORMATS: PaymentFormat[] = ["bysquare", "spayd", "epc"];

/**
 * The format follows something (the IBAN's country, the invoice's payer)
 * until the user picks one; the line says which and why, and opens the
 * three choices.
 */
export function FormatLine({
  chosen,
  format,
  onChoose,
  reason,
}: {
  chosen: boolean;
  format: PaymentFormat;
  onChoose: (format: PaymentFormat) => void;
  /** Why this format, while the user has not picked one: "(podľa IBAN SK)". */
  reason: string | null;
}) {
  const t = useTranslations("PaymentForm.format");
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-1">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
        <span>
          {t("label")}{" "}
          <b className="text-foreground font-medium">{FORMAT_LABELS[format]}</b>
          {!chosen && reason ? ` ${reason}` : null}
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
