"use client";

import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Error");

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <IconAlertTriangle className="text-destructive size-12" />
      <h1 className="text-foreground text-[28px] leading-9 font-semibold">
        {t("title")}
      </h1>
      <p className="text-muted-foreground max-w-md text-sm">
        {error.message || t("defaultMessage")}
      </p>
      <Button onClick={reset}>
        <IconRefresh />
        {t("retry")}
      </Button>
    </div>
  );
}
