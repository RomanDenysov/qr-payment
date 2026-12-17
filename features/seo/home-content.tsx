import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { PaymentFormat } from "@/features/payment/format";
import { FormatTileAction } from "./format-tile-action";

interface FormatTile {
  description: string;
  format: PaymentFormat;
  name: string;
  region: string;
}

const SECTION_HEADING_CLASS = "text-foreground text-xl font-semibold";

interface BankColumnProps {
  banks: string[];
  title: string;
}

function BankColumn({ title, banks }: BankColumnProps) {
  return (
    <div className="space-y-3">
      <h3 className="text-foreground text-sm font-semibold">{title}</h3>
      <ul className="flex flex-wrap gap-2">
        {banks.map((bank) => (
          <li key={bank}>
            <Badge className="h-6 px-2.5 text-[0.8rem]" variant="outline">
              {bank}
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Long-form SEO content (how-to steps, payment-format trio, supported
 * banks). Rendered below the generator, after the row of anchors, so
 * first-time visitors get "how / what / which banks" before objections
 * (FAQ) and the developer API section. Supplies head-term + format/bank entity
 * coverage for long-tail queries.
 */
export async function HomeContentSections() {
  const t = await getTranslations("HomeContent");
  const formats = t.raw("formats") as FormatTile[];
  const steps = t.raw("section2Steps") as string[];
  const banksSlovak = t.raw("section3Banks1") as string[];
  const banksCzech = t.raw("section3Banks2") as string[];

  return (
    <>
      <section className="scroll-mt-20 space-y-6" id="how-it-works">
        <h2 className={SECTION_HEADING_CLASS}>{t("section2Title")}</h2>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li className="flex flex-col gap-2" key={step}>
              <span className="text-link font-mono text-sm tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="text-sm/relaxed">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20 scroll-mt-20 space-y-6" id="formats">
        <h2 className={SECTION_HEADING_CLASS}>{t("section1Title")}</h2>
        <p className="text-muted-foreground max-w-prose">
          {t("section1Para1")}
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {formats.map((format) => (
            <Card
              className="focus-within:ring-foreground/40 relative"
              interactive
              key={format.name}
              size="sm"
            >
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary">{format.name}</Badge>
                  <span className="text-muted-foreground text-xs">
                    {format.region}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="text-muted-foreground flex-1 text-sm/relaxed">
                {format.description}
              </CardContent>
              <div className="flex justify-center border-t px-3 pt-3">
                <FormatTileAction
                  format={format.format}
                  label={t("formatUse")}
                />
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-20 space-y-6">
        <h2 className={SECTION_HEADING_CLASS}>{t("section3Title")}</h2>
        <div className="grid gap-8 sm:grid-cols-2">
          <BankColumn banks={banksSlovak} title={t("section3Col1")} />
          <BankColumn banks={banksCzech} title={t("section3Col2")} />
        </div>
      </section>
    </>
  );
}
