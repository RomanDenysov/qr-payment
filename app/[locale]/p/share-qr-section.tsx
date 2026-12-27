"use client";

import { IconCopy, IconDownload } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CardContent, CardFooter } from "@/components/ui/card";
import { generatePaymentQR } from "@/features/payment/qr-generator";
import type { PaymentFormData } from "@/features/payment/schema";
import type { ShareBranding } from "@/features/payment/share-link";

interface Props {
  branding: ShareBranding;
  children: ReactNode;
  payment: PaymentFormData;
}

export function ShareQRSection({ payment, branding, children }: Props) {
  // Kept with its payment: opening another link in the same tab must not
  // leave the previous QR next to the new details.
  const [drawn, setDrawn] = useState<{
    payment: PaymentFormData;
    /** Null when this payment cannot be drawn. */
    url: string | null;
  } | null>(null);
  const current = drawn?.payment === payment ? drawn : null;
  const qrDataUrl = current?.url ?? null;
  const t = useTranslations("QRPreview");

  useEffect(() => {
    let cancelled = false;
    generatePaymentQR(payment, {
      ...branding,
      logo: null,
    })
      .then((result) => {
        if (!cancelled) {
          setDrawn({ payment, url: result });
        }
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        console.error("[ShareQRSection] Failed to generate QR code", error, {
          format: payment.format ?? "bysquare",
        });
        setDrawn({ payment, url: null });
      });
    return () => {
      cancelled = true;
    };
  }, [payment, branding]);

  const handleDownload = () => {
    if (!qrDataUrl) {
      return;
    }
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `qr-payment-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    track("shared_qr_downloaded");
  };

  const handleCopy = async () => {
    if (!qrDataUrl) {
      return;
    }
    try {
      const response = await fetch(qrDataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      track("shared_qr_copied");
      toast.success(t("copied"));
    } catch (error) {
      console.error("[ShareQRSection] Failed to copy QR image", error);
      toast.error(t("copyFailed"));
    }
  };

  return (
    <>
      <CardContent className="flex flex-col items-center gap-4 py-4">
        {qrDataUrl ? (
          <div
            className="w-full p-2"
            style={{ backgroundColor: branding.bgColor }}
          >
            <Image
              alt="QR payment code"
              className="w-full rounded-none"
              height={384}
              src={qrDataUrl}
              width={384}
            />
          </div>
        ) : (
          <div className="flex aspect-square w-full items-center justify-center">
            {current ? (
              <p className="text-destructive text-sm" role="alert">
                {t("generateFailed")}
              </p>
            ) : (
              <div className="border-muted-foreground size-6 animate-spin rounded-full border-2 border-t-transparent" />
            )}
          </div>
        )}
        {children}
      </CardContent>
      {qrDataUrl ? (
        <CardFooter className="divide-border divide-x p-0">
          <Button
            className="h-12 flex-1"
            onClick={handleDownload}
            variant="ghost"
          >
            <IconDownload />
            {t("download")}
          </Button>
          <Button className="h-12 flex-1" onClick={handleCopy} variant="ghost">
            <IconCopy />
            {t("copy")}
          </Button>
        </CardFooter>
      ) : null}
    </>
  );
}
