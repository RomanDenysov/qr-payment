import { track } from "@vercel/analytics";
import { useEffect, useState } from "react";
import { useDraftActions, useDraftData, useDraftReady } from "./draft-store";
import { clearedOptionalField, splitOptionalFields } from "./form-fields";
import type { OptionalFieldKey } from "./optional-fields";
import { OPTIONAL_FIELDS } from "./optional-fields";
import {
  useEnabledOptionalFields,
  useOptionalFieldsActions,
} from "./optional-fields-store";
import { withoutUndo } from "./undo";

/**
 * The optional fields in the form and those still to offer. A choice is
 * persisted per format and applied after mount, so the server and the first
 * client render match.
 */
export function useOptionalExtras() {
  const data = useDraftData();
  const { format } = data;
  const ready = useDraftReady();
  const { setField, setFields } = useDraftActions();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const enabledExtras = useEnabledOptionalFields(format);
  const { enable, disable } = useOptionalFieldsActions();
  const { hidden, visible } = splitOptionalFields(
    data,
    mounted ? enabledExtras : []
  );

  // A shown standing order group always has a periodicity, so the select never
  // displays one value while the draft holds none (after opting in, Clear or a
  // reload with the group still opted in).
  const isStandingOrder = visible.includes("periodicity");
  // Waits for the saved draft: an edit before it is back would win over it.
  useEffect(() => {
    if (ready && isStandingOrder && !data.periodicity) {
      withoutUndo(() => setField("periodicity", "monthly"));
    }
  }, [ready, isStandingOrder, data.periodicity, setField]);

  const toggleExtra = (key: OptionalFieldKey) => {
    const shown = visible.includes(key);
    if (shown) {
      disable(format, key);
      setFields(clearedOptionalField(key));
    } else {
      enable(format, key);
      if (OPTIONAL_FIELDS[key].inputType === "checkbox") {
        setField(key, true);
      }
    }
    track("optional_field_toggled", { format, field: key, enabled: !shown });
  };

  return {
    hiddenExtras: hidden,
    isStandingOrder,
    toggleExtra,
    visibleExtras: visible,
  };
}
