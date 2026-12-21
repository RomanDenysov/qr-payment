import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { BackupActions } from "@/features/backup/components/backup-actions";
import { HistoryCount } from "@/features/history/components/history-count";
import { HistoryTable } from "@/features/history/components/history-table";
import { pickMessages } from "@/i18n/client-messages";
import { getAlternates } from "@/lib/seo";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return {
    title: t("historyTitle"),
    description: t("historyDescription"),
    alternates: getAlternates(locale, "/historia"),
    // Every visitor's history is their own and empty to a crawler.
    robots: { follow: true, index: false },
  };
}

export default async function HistoryPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "History.page" });

  return (
    <div className="flex flex-1 flex-col gap-6 pt-10 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-foreground text-[28px] leading-9 font-semibold">
            {t("title")}
          </h1>
          <HistoryCount />
        </div>
        <NextIntlClientProvider messages={await pickMessages(["Backup"])}>
          <BackupActions />
        </NextIntlClientProvider>
      </header>
      <HistoryTable />
    </div>
  );
}
