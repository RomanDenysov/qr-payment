import type { CurrencyCode } from "bysquare/pay";
import { electronicFormatIBAN, isValidIBAN } from "ibantools";
import QRCode from "qrcode";
import { buildColorOption } from "./qr-color";
import { InvalidIBANError } from "./qr-generator";
import { buildQrPayload } from "./qr-payload";

interface ServerQrInput {
  amount?: number;
  bic?: string;
  constantSymbol?: string;
  currency?: CurrencyCode;
  format?: "bysquare" | "epc" | "spayd";
  iban: string;
  instantPayment?: boolean;
  invoiceId?: string;
  paymentDueDate?: string;
  paymentNote?: string;
  purposeCode?: string;
  recipientName?: string;
  spaydReference?: string;
  specificSymbol?: string;
  variableSymbol?: string;
}

interface ServerQrOptions {
  darkColor?: string;
  errorCorrectionLevel?: "L" | "M" | "Q" | "H";
  format?: "png" | "svg";
  lightColor?: string;
  margin?: number;
  size?: number;
}

export async function generatePaymentQRServer(
  data: ServerQrInput,
  opts: ServerQrOptions = {}
): Promise<string> {
  const cleanIban = electronicFormatIBAN(data.iban);
  if (!(cleanIban && isValidIBAN(cleanIban))) {
    throw new InvalidIBANError(data.iban);
  }

  const format = opts.format ?? "png";
  const size = opts.size ?? 300;
  const margin = opts.margin ?? 2;

  const { payload, errorCorrectionLevel: derivedEcc } = buildQrPayload(
    data,
    cleanIban,
    data.currency
  );
  const errorCorrectionLevel = opts.errorCorrectionLevel ?? derivedEcc;
  const color = buildColorOption(opts.darkColor, opts.lightColor);

  if (format === "svg") {
    return await QRCode.toString(payload, {
      type: "svg",
      width: size,
      margin,
      errorCorrectionLevel,
      ...(color && { color }),
    });
  }

  return await QRCode.toDataURL(payload, {
    width: size,
    margin,
    errorCorrectionLevel,
    ...(color && { color }),
  });
}
