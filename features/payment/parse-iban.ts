import { electronicFormatIBAN, isValidIBAN } from "ibantools";

/** The IBAN without spaces and in upper case, or null when it is not valid. */
export function parseIban(value: string): string | null {
  const electronic = electronicFormatIBAN(value);
  return electronic && isValidIBAN(electronic) ? electronic : null;
}
