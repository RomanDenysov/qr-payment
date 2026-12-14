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
import { Link } from "@/i18n/navigation";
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
  const ta = await getTranslations({
    locale,
    namespace: "HomeContent.anchors",
  });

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
      <nav
        aria-label={ta("label")}
        className="mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t pt-6 pb-8 text-sm"
      >
        <a
          className="text-link underline underline-offset-2"
          href="#how-it-works"
        >
          {ta("how")}
        </a>
        <a className="text-link underline underline-offset-2" href="#formats">
          {ta("formats")}
        </a>
        <a className="text-link underline underline-offset-2" href="#faq">
          {ta("faq")}
        </a>
        <Link className="text-link underline underline-offset-2" href="/navody">
          {ta("guides")}
        </Link>
        <a className="text-link underline underline-offset-2" href="#api">
          {ta("api")}
        </a>
      </nav>
      <HomeContentSections />
      <UsageStats />
      {/* okfaktura has a Slovak and a Czech site; en has none of its own. */}
      {locale === "sk" || locale === "cs" ? (
        <OkfakturaBanner className="mt-16" czech={locale === "cs"} />
      ) : null}
      <CommunityBanner className={locale === "en" ? "mt-16" : "mt-6"} />
      <FaqSection className="mt-16" locale={locale} />
      <section className="mt-16 scroll-mt-20 space-y-6" id="api">
        <h2 className="text-foreground text-xl font-semibold">
          {tm("sectionApi")}
        </h2>
        <DynamicApiCard />
      </section>
    </div>
  );
}
