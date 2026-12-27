"use client";

import { IconCheck } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { IBANAutocomplete } from "@/components/iban-autocomplete";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { detectBank } from "@/lib/iban-bank";
import { formatForIban } from "../draft";
import { useDraft, useDraftActions } from "../draft-store";
import { errorList, suggestionFields } from "../form-fields";
import type { PaymentFormat } from "../format";
import { FormatLine } from "./format-line";

const WHITESPACE_RE = /\s/gu;

/** The account, the bank it belongs to, and the QR format that follows from its country. */
export function IbanField({ error }: { error: string | undefined }) {
  const draft = useDraft();
  const { data } = draft;
  const { format } = data;
  const { chooseFormat, setFields, setIban, touch } = useDraftActions();
  const t = useTranslations("PaymentForm");
  const tFormat = useTranslations("PaymentForm.format");
  const detectedBank = detectBank(data.iban);

  const handleFormatChange = (next: PaymentFormat) => {
    chooseFormat(next);
    track("format_selected", { format: next });
  };

  return (
    <Field>
      <FieldLabel htmlFor="iban">{t("ibanOrAccount")}</FieldLabel>
      <div className="relative">
        <IBANAutocomplete
          className={detectedBank ? "pr-36" : undefined}
          hasError={Boolean(error)}
          id="iban"
          isValid={Boolean(detectedBank)}
          onBlur={() => touch("iban")}
          onChange={setIban}
          onSelectPayment={(payment) => setFields(suggestionFields(payment))}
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
      <FieldError errors={errorList(error)} />
      <FormatLine
        chosen={Boolean(draft.formatChosen)}
        format={format}
        onChoose={handleFormatChange}
        reason={
          formatForIban(data.iban) === format
            ? tFormat("fromIban", {
                country: data.iban
                  .replace(WHITESPACE_RE, "")
                  .slice(0, 2)
                  .toUpperCase(),
              })
            : null
        }
      />
    </Field>
  );
}
