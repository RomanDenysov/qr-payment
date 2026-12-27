import { useLocale } from "next-intl";
import { useEffect, useEffectEvent, useRef } from "react";
import { filledFields } from "./draft";
import { draftStore, useDraftActions, useDraftReady } from "./draft-store";
import { requestedFormat } from "./form-fields";
import type { PaymentFormat } from "./format";
import { SELECT_FORMAT_EVENT } from "./format";
import { hasStoredPreferences } from "./store";
import { withoutUndo } from "./undo";

/** Formats that come from outside the form: the format tiles, a landing page's link, the Czech first visit. */
export function useEntryFormat(): void {
  const ready = useDraftReady();
  const locale = useLocale();
  const { chooseFormat, setFormat } = useDraftActions();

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
    const requested = requestedFormat(window.location.search);
    withoutUndo(() => {
      // Only an empty form: a payment opened from the QR reader keeps its
      // format, since SPAYD would also turn its euros into crowns.
      const { data, mode } = draftStore.getState().draft;
      const untouched =
        mode !== "invoice" &&
        filledFields(data).every(
          (field) => field === "format" || field === "currency"
        );
      if (locale === "cs" && untouched && !hasStoredPreferences()) {
        setFormat("spayd");
      }
      // A link's format is for this visit; the user's own choice stays saved.
      if (requested) {
        chooseFormat(requested, false);
      }
    });
  }, [ready, locale, chooseFormat, setFormat]);
}
