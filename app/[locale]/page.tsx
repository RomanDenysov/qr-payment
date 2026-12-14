import { getTranslations } from "next-intl/server";
import { CommunityBanner } from "@/components/community-banner";
import { DynamicApiCard } from "@/features/api/api-card-dynamic";
import { FaqSection } from "@/features/faq/faq-section";
import { MOBILE_QR_SLOT_ID } from "@/features/payment/components/mobile-qr";
import { PaymentFormCard } from "@/features/payment/components/payment-form-card";
import { QRPreviewCard } from "@/features/payment/components/qr-preview-card";
import { OkfakturaBanner } from "@/features/promo/components/okfaktura-banner";
import { HomeContentSections } from "@/features/seo/home-content";
import { UsageStats } from "@/features/stats/usage-stats";
import { getAlternates } from "@/lib/seo";
import { HomeJsonLd } from "./home-json-ld";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return { alternates: getAlternates(locale) };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "PaymentForm" });
  const tm = await getTranslations({ locale, namespace: "Metadata" });

  return (
    <div className="flex-1 pb-24 lg:pb-0">
      <HomeJsonLd />
      <section
        aria-label={tm("homeH1")}
        className="scroll-mt-20"
        id="generator"
      >
        <div
          className="sticky top-0 z-30 -mx-4 md:-mx-8 lg:hidden"
          id={MOBILE_QR_SLOT_ID}
        />
        <div className="grid gap-10 pt-8 lg:grid-cols-[minmax(0,600px)_400px] lg:justify-between lg:gap-14">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="border-b pb-3">
              <h1 className="text-[28px] leading-9 font-semibold">
                {t("heading")}
              </h1>
            </div>
            <p className="text-muted-foreground max-w-sm">{t("intro")}</p>
            <PaymentFormCard />
          </div>
          <QRPreviewCard />
        </div>
      </section>
      <UsageStats />
      {/* okfaktura has a Slovak and a Czech site; en has none of its own. */}
      {locale === "sk" || locale === "cs" ? (
        <OkfakturaBanner className="mt-16 sm:mt-20" czech={locale === "cs"} />
      ) : null}
      <CommunityBanner
        className={locale === "en" ? "mt-16 sm:mt-20" : "mt-8"}
      />
      <HomeContentSections />
      <FaqSection className="mt-20 sm:mt-24" locale={locale} />
      <h2 className="font-pixel text-foreground mt-20 text-lg font-bold tracking-wide sm:mt-24 sm:text-xl">
        {t("sectionApi")}
      </h2>
      <section className="mt-6">
        <DynamicApiCard />
      </section>
    </div>
  );
}
