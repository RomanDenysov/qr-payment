import { CurrencyCode } from "bysquare/pay";
import { electronicFormatIBAN, isValidIBAN } from "ibantools";
import { renderCustomizerQR } from "@/features/customizer/renderer";
import { validateScannability } from "@/features/customizer/scannability";
import type { CustomizerConfig } from "@/features/customizer/types";
import { buildQrPayload } from "@/features/payment/qr-payload";
import type { PaymentFormData } from "@/features/payment/schema";

export type ScanState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok" }
  | { status: "at-risk"; reason: "decode_failed" | "payload_mismatch" };

function buildExpectedPayload(data: PaymentFormData): string | null {
  const cleanIban = electronicFormatIBAN(data.iban);
  if (!(cleanIban && isValidIBAN(cleanIban))) {
    return null;
  }
  const currency =
    data.currency === "CZK" ? CurrencyCode.CZK : CurrencyCode.EUR;
  const { payload } = buildQrPayload(data, cleanIban, currency);
  return payload;
}

export async function runRenderAndScan(
  payment: PaymentFormData,
  config: CustomizerConfig
): Promise<{ url: string; scan: ScanState }> {
  const url = await renderCustomizerQR(payment, config);
  const expected = buildExpectedPayload(payment);
  if (!expected) {
    return { url, scan: { status: "idle" } };
  }
  const result = await validateScannability(url, expected);
  const scan: ScanState = result.ok
    ? { status: "ok" }
    : { status: "at-risk", reason: result.reason };
  return { url, scan };
}

/** The QR alone, for a download at another size. */
export function renderQr(
  payment: PaymentFormData,
  config: CustomizerConfig
): Promise<string> {
  return renderCustomizerQR(payment, config);
}
