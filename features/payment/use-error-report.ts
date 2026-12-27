import { track } from "@vercel/analytics";
import { useEffect, useRef } from "react";
import { useDraftData } from "./draft-store";
import { shownErrorFields } from "./form-fields";
import type { FieldErrors } from "./use-draft-status";

/** Tells analytics which fields showed an error, once per set of fields. It gets their names and the format, never the values. */
export function useErrorReport(errors: FieldErrors): void {
  const data = useDraftData();
  const { format } = data;
  const fields = shownErrorFields(errors, data);
  const reportedErrors = useRef(new Set<string>());
  useEffect(() => {
    if (!fields || reportedErrors.current.has(fields)) {
      return;
    }
    reportedErrors.current.add(fields);
    track("qr_validation_failed", { format, fields });
  }, [fields, format]);
}
