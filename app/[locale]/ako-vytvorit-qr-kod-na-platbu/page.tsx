import { getTranslations } from "next-intl/server";
import { JsonLdScript } from "@/components/json-ld";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import type { FaqItem } from "@/lib/seo";
import {
  breadcrumbJsonLd,
  faqPageJsonLd,
  getAlternates,
  getOgLocale,
  localePath,
} from "@/lib/seo";

const GUIDE_PATH = "/ako-vytvorit-qr-kod-na-platbu";

const SECTION_HEADING_CLASS =
  "font-bold font-pixel text-foreground text-lg tracking-wide sm:text-xl";

interface GuideStep {
  name: string;
  text: string;
}

interface GuideFormat {
  description: string;
  name: string;
  region: string;
}

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    title: t("guideTitle"),
    description: t("guideDescription"),
    alternates: getAlternates(locale, GUIDE_PATH),
    openGraph: {
      title: t("guideTitle"),
      description: t("guideDescription"),
      url: localePath(locale, GUIDE_PATH),
      locale: getOgLocale(locale),
    },
  };
}

export default async function GuidePage({ params }: Props) {
  const { locale } = await params;

  const t = await getTranslations({ locale, namespace: "Guide" });
  const tMeta = await getTranslations({ locale, namespace: "Metadata" });
  const tNav = await getTranslations({ locale, namespace: "Nav" });

  const steps = t.raw("steps") as GuideStep[];
  const formats = t.raw("formats") as GuideFormat[];
  const faqItems = t.raw("faq") as FaqItem[];

  const howToLd = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: t("h1"),
    description: tMeta("guideDescription"),
    totalTime: "PT1M",
    estimatedCost: { "@type": "MonetaryAmount", currency: "EUR", value: "0" },
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      name: step.name,
      text: step.text,
      position: index + 1,
    })),
  };

  return (
    <div className="flex-1 pt-5 sm:pt-8 md:pt-16">
      <JsonLdScript data={howToLd} />
      <JsonLdScript data={faqPageJsonLd(faqItems)} />
      <JsonLdScript
        data={breadcrumbJsonLd(locale, tNav("home"), {
          name: t("h1"),
          path: GUIDE_PATH,
        })}
      />
      <div className="mx-auto max-w-4xl">
        <h1 className={SECTION_HEADING_CLASS}>{t("h1")}</h1>
        <p className="text-muted-foreground mt-6">{t("intro1")}</p>
        <p className="text-muted-foreground mt-4">{t("intro2")}</p>

        <section className="mt-16 space-y-6">
          <h2 className={SECTION_HEADING_CLASS}>{t("stepsTitle")}</h2>
          <ol className="grid gap-4 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li
                className="bg-card ring-foreground/10 flex gap-3 p-4 ring-1"
                key={step.name}
              >
                <span className="font-pixel text-muted-foreground/50 text-base font-bold tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="text-sm/relaxed">
                  <span className="text-foreground block font-semibold">
                    {step.name}
                  </span>
                  <span className="text-muted-foreground">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16 space-y-6">
          <h2 className={SECTION_HEADING_CLASS}>{t("formatsTitle")}</h2>
          <p className="text-muted-foreground">{t("formatsIntro")}</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {formats.map((format) => (
              <Card key={format.name} size="sm">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{format.name}</Badge>
                    <span className="text-muted-foreground font-mono text-[0.7rem] tracking-wide uppercase">
                      {format.region}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="text-muted-foreground text-sm/relaxed">
                  {format.description}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="border-foreground/10 mt-16 border border-dashed px-4 py-5">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-foreground font-semibold">{t("ctaTitle")}</p>
              <p className="text-muted-foreground mt-0.5 text-sm">
                {t("ctaText")}
              </p>
            </div>
            <Link className={buttonVariants({ size: "lg" })} href="/">
              {t("ctaButton")}
            </Link>
          </div>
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
