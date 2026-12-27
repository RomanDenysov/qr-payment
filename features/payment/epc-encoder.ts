import { electronicFormatIBAN } from "ibantools";
import { sanitizeForEpc } from "@/lib/sanitize";

import { EpcPayloadTooLargeError } from "./epc-payload-error";
import { EpcTextError } from "./epc-text-error";
import { epcTextProblem } from "./field-rules";

export { EpcPayloadTooLargeError } from "./epc-payload-error";

const EPC_MAX_BYTES = 331;

const TRAILING_EMPTY_LINES_RE = /\n+$/u;

interface EpcInput {
  /** In whole cents, see `buildQrPayload`. */
  amount?: number;
  beneficiaryName: string;
  bic?: string;
  iban: string;
  purposeCode?: string;
  remittanceText?: string;
}

function assertEncodable(input: EpcInput): void {
  const nameProblem = epcTextProblem(input.beneficiaryName, "recipientName");
  if (nameProblem) {
    throw new EpcTextError(
      nameProblem === "tooLong"
        ? "Recipient name is over 70 characters in the EPC QR code"
        : "EPC QR code needs a recipient name in Latin letters"
    );
  }
  if (
    input.remittanceText &&
    epcTextProblem(input.remittanceText, "paymentNote") === "tooLong"
  ) {
    throw new EpcTextError(
      "Payment note is over 140 characters in the EPC QR code"
    );
  }
}

/**
 * Encodes payment data into the EPC QR code payload: up to 12 fixed lines,
 * and nothing after the last one that holds something (EPC069-12).
 * See: https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/quick-response-code-guidelines
 */
export function encodeEpcQr(input: EpcInput): string {
  assertEncodable(input);
  const iban = electronicFormatIBAN(input.iban) ?? input.iban;
  const name = sanitizeForEpc(input.beneficiaryName);
  const amount = input.amount ? `EUR${input.amount.toFixed(2)}` : "";
  const remittance = input.remittanceText
    ? sanitizeForEpc(input.remittanceText)
    : "";
  const purpose = input.purposeCode
    ? sanitizeForEpc(input.purposeCode).toUpperCase().slice(0, 4)
    : "";

  const lines = [
    "BCD", // 1. Service Tag
    "002", // 2. Version
    "1", // 3. Character set (UTF-8)
    "SCT", // 4. Identification
    input.bic ?? "", // 5. BIC (optional)
    name, // 6. Beneficiary name
    iban, // 7. IBAN
    amount, // 8. Amount
    purpose, // 9. Purpose code (AT-44)
    "", // 10. Structured reference (unused)
    remittance, // 11. Remittance text (unstructured)
    "", // 12. Beneficiary to originator info (unused)
  ];

  const payload = lines.join("\n").replace(TRAILING_EMPTY_LINES_RE, "");
  const byteLength = new TextEncoder().encode(payload).length;

  if (byteLength > EPC_MAX_BYTES) {
    throw new EpcPayloadTooLargeError(byteLength);
  }

  return payload;
}
