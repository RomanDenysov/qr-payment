import { Version } from "bysquare";
import { CurrencyCode, encode, PaymentOptions } from "bysquare/pay";
import { encodeEpcQr } from "./epc-encoder";
import { MAX_AMOUNT, normalizeBic, roundToCents } from "./field-rules";
import type { PaymentFormat } from "./format";
import { InvalidAmountError } from "./invalid-amount-error";
import { encodeSpaydQr } from "./spayd-encoder";
import type { Periodicity } from "./standing-order";
import { hasPaymentDay, toBysquarePeriodicity } from "./standing-order";

interface QrPayloadInput {
  amount?: number;
  bic?: string;
  constantSymbol?: string;
  format?: PaymentFormat;
  iban: string;
  instantPayment?: boolean;
  invoiceId?: string;
  paymentDueDate?: string;
  paymentNote?: string;
  /** PAY by square only. Empty or missing makes a one-off payment. */
  periodicity?: Periodicity | "";
  purposeCode?: string;
  recipientName?: string;
  spaydReference?: string;
  specificSymbol?: string;
  standingOrderDay?: string;
  standingOrderLastDate?: string;
  variableSymbol?: string;
}

/** bysquare expects YYYYMMDD; the form and API use YYYY-MM-DD. */
function toCompactDate(iso: string): string {
  return iso.replaceAll("-", "");
}

type BysquarePayment = Parameters<typeof encode>[0]["payments"][0];

/** Turns a one-off payment into a standing order when a periodicity is set. */
function withStandingOrder(
  payment: BysquarePayment,
  data: QrPayloadInput
): BysquarePayment {
  const { periodicity } = data;
  if (!periodicity) {
    return payment;
  }
  const day = Number(data.standingOrderDay);
  return {
    ...payment,
    type: PaymentOptions.StandingOrder,
    periodicity: toBysquarePeriodicity(periodicity),
    ...(hasPaymentDay(periodicity) && day > 0 && { day }),
    ...(data.standingOrderLastDate && {
      lastDate: toCompactDate(data.standingOrderLastDate),
    }),
  } as BysquarePayment;
}

function encodeBysquare(
  data: QrPayloadInput,
  cleanIban: string,
  currencyCode: CurrencyCode
): string {
  const payment: BysquarePayment = {
    type: PaymentOptions.PaymentOrder,
    ...(data.amount && { amount: data.amount }),
    currencyCode,
    bankAccounts: [{ iban: cleanIban, ...(data.bic && { bic: data.bic }) }],
    ...(data.variableSymbol && { variableSymbol: data.variableSymbol }),
    ...(data.specificSymbol && { specificSymbol: data.specificSymbol }),
    ...(data.constantSymbol && { constantSymbol: data.constantSymbol }),
    // For a standing order this is the date of the first payment.
    ...(data.paymentDueDate && {
      paymentDueDate: toCompactDate(data.paymentDueDate),
    }),
    ...(data.paymentNote && { paymentNote: data.paymentNote }),
    // An empty name encodes the same as no beneficiary at all.
    beneficiary: { name: data.recipientName ?? "" },
  };

  // Spec 1.0.0 on purpose: 1.1.0+ is not read by every banking app (bysquare
  // itself named Tatra banka), and 1.2.0 makes the beneficiary name mandatory.
  return encode(
    {
      ...(data.invoiceId && { invoiceId: data.invoiceId }),
      payments: [withStandingOrder(payment, data)],
    },
    { deburr: true, validate: true, version: Version["1.0.0"] }
  );
}

function buildEpcPayload(data: QrPayloadInput, cleanIban: string): string {
  return encodeEpcQr({
    iban: cleanIban,
    amount: data.amount,
    beneficiaryName: data.recipientName ?? "",
    bic: data.bic,
    remittanceText: data.paymentNote ?? undefined,
    purposeCode: data.purposeCode || undefined,
  });
}

function buildSpaydPayload(
  data: QrPayloadInput,
  cleanIban: string,
  currencyCode: CurrencyCode
): string {
  return encodeSpaydQr({
    iban: cleanIban,
    amount: data.amount,
    currency: currencyCode === CurrencyCode.CZK ? "CZK" : "EUR",
    variableSymbol: data.variableSymbol || undefined,
    specificSymbol: data.specificSymbol || undefined,
    constantSymbol: data.constantSymbol || undefined,
    recipientName: data.recipientName || undefined,
    paymentNote: data.paymentNote || undefined,
    bic: data.bic,
    dueDate: data.paymentDueDate || undefined,
    reference: data.spaydReference || undefined,
    instantPayment: data.instantPayment,
  });
}

/**
 * The amount every format encodes, in whole cents. 0 and a missing amount
 * mean the payer fills it in; an amount that only rounds to 0 must not turn
 * into that.
 */
function payableAmount(amount: number | undefined): number | undefined {
  if (amount == null || amount === 0) {
    return;
  }
  const rounded = roundToCents(amount);
  if (!(rounded > 0 && rounded <= MAX_AMOUNT)) {
    throw new InvalidAmountError(amount);
  }
  return rounded;
}

/** The one place where an amount and a BIC get the form a QR carries. */
export function buildQrPayload(
  input: QrPayloadInput,
  cleanIban: string,
  currencyCode: CurrencyCode = CurrencyCode.EUR
): { payload: string; errorCorrectionLevel: "H" | "M" } {
  const data = {
    ...input,
    amount: payableAmount(input.amount),
    bic: input.bic ? normalizeBic(input.bic) || undefined : undefined,
  };
  const format = data.format ?? "bysquare";

  if (format === "epc") {
    return {
      payload: buildEpcPayload(data, cleanIban),
      errorCorrectionLevel: "M",
    };
  }

  if (format === "spayd") {
    return {
      payload: buildSpaydPayload(data, cleanIban, currencyCode),
      errorCorrectionLevel: "M",
    };
  }

  return {
    payload: encodeBysquare(data, cleanIban, currencyCode),
    errorCorrectionLevel: "H",
  };
}
