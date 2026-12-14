import { useMemo } from "react";
import type { Guardrail } from "./guardrails";
import { checkGuardrails } from "./guardrails";
import { useCustomizerConfig } from "./store";

export function useGuardrails(): Guardrail[] {
  const config = useCustomizerConfig();
  return useMemo(() => checkGuardrails(config), [config]);
}
