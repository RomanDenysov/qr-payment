import { getTranslations } from "next-intl/server";
import { RevealList } from "@/components/reveal-list";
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

const SECTION_HEADING_CLASS =
  "font-bold font-pixel text-foreground text-lg tracking-wide sm:text-xl";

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
 * Long-form SEO content (explainer, payment-format trio, how-to steps,
 * supported banks). Rendered directly below the generator so first-time
 * visitors get "what is this / how / which banks" before objections (FAQ)
 * and the developer API section. Supplies head-term + format/bank entity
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
      <section className="mt-24 space-y-6 sm:mt-32">
        <h2 className={SECTION_HEADING_CLASS}>{t("section1Title")}</h2>
        <p className="text-muted-foreground">{t("section1Para1")}</p>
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
                  <span className="text-muted-foreground font-mono text-[0.7rem] tracking-wide uppercase">
                    {format.region}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="text-muted-foreground flex-1 text-sm/relaxed">
                {format.description}
              </CardContent>
              <div className="border-foreground/10 flex justify-center border-t px-3 pt-3">
                <FormatTileAction
                  format={format.format}
                  label={t("formatUse")}
                />
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-20 space-y-6 sm:mt-24">
        <h2 className={SECTION_HEADING_CLASS}>{t("section2Title")}</h2>
        <RevealList className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li
              className="bg-card ring-foreground/10 flex gap-3 p-4 ring-1"
              key={step}
              style={{ transitionDelay: `${index * 60}ms` }}
            >
              <span className="font-pixel text-muted-foreground/50 text-base font-bold tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="text-muted-foreground text-sm/relaxed">
                {step}
              </span>
            </li>
          ))}
        </RevealList>
      </section>

      <section className="mt-20 space-y-6 sm:mt-24">
        <h2 className={SECTION_HEADING_CLASS}>{t("section3Title")}</h2>
        <div className="grid gap-8 sm:grid-cols-2">
          <BankColumn banks={banksSlovak} title={t("section3Col1")} />
          <BankColumn banks={banksCzech} title={t("section3Col2")} />
        </div>
      </section>
    </>
  );
}
