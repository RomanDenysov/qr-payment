"use client";

import { IconPhotoScan } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useState } from "react";
import { CopyIbanButton } from "@/components/copy-iban-button";
import { FileDropzone } from "@/components/file-dropzone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FORMAT_LABELS } from "@/features/payment/format";
import type { PaymentFormData } from "@/features/payment/schema";
import { isWeekdayPeriodicity } from "@/features/payment/standing-order";
import { usePaymentActions } from "@/features/payment/store";
import { useRouter } from "@/i18n/navigation";
import { formatAmount } from "@/lib/utils";
import type { DecodeWarning } from "../decode-payload";
import { decodePayload } from "../decode-payload";
import { readQrFromImage } from "../read-qr-image";

type ReadError = "noQr" | "notPayment" | "readFailed";

type ReaderState =
  | { status: "idle" | "reading" }
  | { status: "error"; error: ReadError }
  | { status: "done"; payment: PaymentFormData; warnings: DecodeWarning[] };

type Source = "image" | "text";

/** A weekday name for weekly standing orders, the day of month otherwise. */
function formatStandingOrderDay(
  payment: PaymentFormData,
  tForm: (key: string) => string
): string | undefined {
  const { periodicity, standingOrderDay } = payment;
  if (!(periodicity && standingOrderDay)) {
    return;
  }
  return isWeekdayPeriodicity(periodicity)
    ? tForm(`weekday.${standingOrderDay}`)
    : standingOrderDay;
}

/** Reads a payment QR from an image or its text and shows what it pays. */
export function QrReader() {
  const t = useTranslations("Reader");
  const [state, setState] = useState<ReaderState>({ status: "idle" });
  const [text, setText] = useState("");

  const fail = (error: ReadError, source: Source) => {
    setState({ status: "error", error });
    track("qr_decoded", { source, format: "none", error });
  };

  const showDecoded = (decoded: string, source: Source) => {
    const result = decodePayload(decoded);
    if (!result.ok) {
      fail("notPayment", source);
      return;
    }
    setState({ status: "done", ...result });
    track("qr_decoded", { source, format: result.payment.format });
  };

  const handleImage = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setState({ status: "reading" });
    try {
      const decoded = await readQrFromImage(file);
      if (decoded) {
        showDecoded(decoded, "image");
      } else {
        fail("noQr", "image");
      }
    } catch (error) {
      // The browser cannot open the file (HEIC on desktop, a broken image),
      // or jsQR failed to load.
      console.error("[QrReader] Failed to read image", error);
      fail("readFailed", "image");
    }
  };

  // Ctrl+V of a screenshot anywhere on the page. Text pastes into the textarea.
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const file = event.clipboardData?.files[0];
    if (file?.type.startsWith("image/")) {
      event.preventDefault();
      handleImage(file);
    }
  });
  useEffect(() => {
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <FileDropzone
          accept="image/*"
          description={t("uploadDescription")}
          icon={<IconPhotoScan className="size-8" />}
          onFile={handleImage}
          title={t("uploadTitle")}
        />

        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            showDecoded(text, "text");
          }}
        >
          <Label className="text-muted-foreground text-sm" htmlFor="qr-text">
            {t("textLabel")}
          </Label>
          <Textarea
            className="min-h-24 font-mono text-xs"
            id="qr-text"
            onChange={(e) => setText(e.target.value)}
            placeholder="SPD*1.0*ACC:CZ..."
            value={text}
          />
          <Button
            className="self-start"
            disabled={!text.trim()}
            type="submit"
            variant="outline"
          >
            {t("readText")}
          </Button>
        </form>

        <p className="text-muted-foreground text-xs">{t("privacy")}</p>
      </div>

      <ReaderResult state={state} />
    </div>
  );
}

function ReaderResult({ state }: { state: ReaderState }) {
  const t = useTranslations("Reader");
  const tForm = useTranslations("PaymentForm");
  const router = useRouter();
  const { openInForm } = usePaymentActions();

  if (state.status !== "done") {
    return (
      <div
        aria-live="polite"
        className="border-border text-muted-foreground flex min-h-48 items-center justify-center border border-dashed p-6 text-center text-sm"
      >
        {state.status === "error" ? t(`error.${state.error}`) : null}
        {state.status === "reading" ? t("reading") : null}
        {state.status === "idle" ? t("empty") : null}
      </div>
    );
  }

  const { payment, warnings } = state;
  const rows: [string, string | undefined][] = [
    ["BIC", payment.bic],
    [
      tForm("amount"),
      payment.amount ? formatAmount(payment.amount, payment.currency) : "-",
    ],
    [tForm("recipientName"), payment.recipientName],
    ["VS", payment.variableSymbol],
    ["SS", payment.specificSymbol],
    ["KS", payment.constantSymbol],
    [
      payment.format === "epc" ? tForm("paymentReference") : tForm("note"),
      payment.paymentNote,
    ],
    [
      tForm("periodicity"),
      payment.periodicity
        ? tForm(`periodicityOption.${payment.periodicity}`)
        : undefined,
    ],
    [
      payment.periodicity && isWeekdayPeriodicity(payment.periodicity)
        ? tForm("standingOrderWeekday")
        : tForm("standingOrderDay"),
      formatStandingOrderDay(payment, tForm),
    ],
    [
      payment.periodicity ? tForm("firstPaymentDate") : tForm("dueDate"),
      payment.paymentDueDate,
    ],
    [tForm("standingOrderLastDate"), payment.standingOrderLastDate],
    [tForm("invoiceId"), payment.invoiceId],
    [tForm("spaydReference"), payment.spaydReference],
    [tForm("purposeCode"), payment.purposeCode],
    [tForm("instantPayment"), payment.instantPayment ? t("yes") : undefined],
  ];

  const handleOpen = () => {
    openInForm(payment);
    track("qr_decoded_opened", { format: payment.format });
    router.push("/");
  };

  return (
    <Card aria-live="polite">
      <CardHeader className="border-b">
        <CardTitle>{t("resultTitle")}</CardTitle>
        <CardAction>
          <Badge variant="outline">{FORMAT_LABELS[payment.format]}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground shrink-0 text-xs">IBAN</dt>
            <dd className="flex items-center gap-1 text-right text-sm font-medium break-all">
              {payment.iban}
              <CopyIbanButton iban={payment.iban} />
            </dd>
          </div>
          {rows.map(([label, value]) =>
            value ? (
              <div className="flex justify-between gap-4" key={label}>
                <dt className="text-muted-foreground shrink-0 text-xs">
                  {label}
                </dt>
                <dd className="text-right text-sm font-medium break-all">
                  {value}
                </dd>
              </div>
            ) : null
          )}
        </dl>
        {warnings.length > 0 ? (
          <ul className="border-destructive/40 text-destructive space-y-1 border p-3 text-xs">
            {warnings.map((warning) => (
              <li key={warning}>{t(`warning.${warning}`)}</li>
            ))}
          </ul>
        ) : null}
        <Button onClick={handleOpen}>{t("openInForm")}</Button>
        <p className="text-muted-foreground text-xs">{t("openHint")}</p>
      </CardContent>
    </Card>
  );
}
