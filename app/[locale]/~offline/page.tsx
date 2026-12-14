import { IconWifiOff } from "@tabler/icons-react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";

export const metadata: Metadata = {
  title: "Offline",
  robots: {
    index: false,
    follow: false,
  },
};

export default function OfflinePage() {
  return <OfflineContent />;
}

function OfflineContent() {
  const t = useTranslations("Offline");

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <IconWifiOff className="text-muted-foreground size-12" />
      <h1 className="font-pixel text-xl font-bold tracking-wide">
        {t("title")}
      </h1>
      <p className="text-muted-foreground max-w-md text-sm">
        {t("description")}
      </p>
    </div>
  );
}
