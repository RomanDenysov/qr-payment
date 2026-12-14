import { getTranslations } from "next-intl/server";
import { JsonLdScript } from "@/components/json-ld";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { QrReader } from "@/features/reader/components/qr-reader";
import type { FaqItem } from "@/lib/seo";
import {
  breadcrumbJsonLd,
  faqPageJsonLd,
  getAlternates,
  getOgLocale,
  localePath,
} from "@/lib/seo";

const READER_PATH = "/citacka-qr-platby";

const SECTION_HEADING_CLASS = "text-foreground text-xl font-semibold";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    title: t("readerTitle"),
    description: t("readerDescription"),
    alternates: getAlternates(locale, READER_PATH),
    openGraph: {
      title: t("readerTitle"),
      description: t("readerDescription"),
      url: localePath(locale, READER_PATH),
      locale: getOgLocale(locale),
    },
  };
}

/** Payment QR reader: decodes a QR image or its text in the browser. */
export default async function ReaderPage({ params }: Props) {
  const { locale } = await params;

  const t = await getTranslations({ locale, namespace: "Reader" });
  const tNav = await getTranslations({ locale, namespace: "Nav" });

  const faqItems = t.raw("faq") as FaqItem[];

  return (
    <div className="flex-1 pt-10">
      <JsonLdScript data={faqPageJsonLd(faqItems)} />
      <JsonLdScript
        data={breadcrumbJsonLd(locale, tNav("home"), {
          name: t("h1"),
          path: READER_PATH,
        })}
      />
      <div className="max-w-4xl">
        <h1 className="text-foreground text-[28px] leading-9 font-semibold">
          {t("h1")}
        </h1>
        <p className="text-muted-foreground mt-6 mb-8">{t("intro")}</p>

        <QrReader />

        <section className="mt-16 space-y-6">
          <h2 className={SECTION_HEADING_CLASS}>{t("useTitle")}</h2>
          <p className="text-muted-foreground">{t("useCheck")}</p>
          <p className="text-muted-foreground">{t("useConvert")}</p>
        </section>

        <section className="mt-16 space-y-6">
          <h2 className={SECTION_HEADING_CLASS}>{t("faqTitle")}</h2>
          <Accordion>
            {faqItems.map((item) => (
              <AccordionItem key={item.question} value={item.question}>
                <AccordionTrigger>{item.question}</AccordionTrigger>
                <AccordionContent>
                  <p>{item.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </div>
    </div>
  );
}
