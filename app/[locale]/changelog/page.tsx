import { getTranslations } from "next-intl/server";
import { JsonLdScript } from "@/components/json-ld";
import { Badge } from "@/components/ui/badge";
import { linkVariants } from "@/components/ui/link";
import { Separator } from "@/components/ui/separator";
import type {
  ChangelogCategory,
  ChangelogEntry,
} from "@/features/changelog/data";
import { getChangelogData } from "@/features/changelog/data";
import { Link } from "@/i18n/navigation";
import {
  breadcrumbJsonLd,
  getAlternates,
  getOgLocale,
  localePath,
} from "@/lib/seo";

const BADGE_VARIANT: Record<
  ChangelogCategory,
  "default" | "secondary" | "outline" | "destructive"
> = {
  feature: "default",
  api: "secondary",
  improvement: "outline",
  fix: "destructive",
};

const CATEGORY_LABEL_KEY: Record<ChangelogCategory, string> = {
  feature: "categoryFeature",
  api: "categoryApi",
  fix: "categoryFix",
  improvement: "categoryImprovement",
};

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  const entries = getChangelogData(locale);
  const newest = entries[0]?.date;
  const oldest = entries.at(-1)?.date;

  return {
    title: t("changelogTitle"),
    description: t("changelogDescription"),
    alternates: getAlternates(locale, "/changelog"),
    openGraph: {
      type: "article" as const,
      title: t("changelogTitle"),
      description: t("changelogDescription"),
      url: localePath(locale, "/changelog"),
      locale: getOgLocale(locale),
      ...(oldest && { publishedTime: new Date(oldest).toISOString() }),
      ...(newest && { modifiedTime: new Date(newest).toISOString() }),
    },
    ...(newest && {
      other: {
        "article:modified_time": new Date(newest).toISOString(),
      },
    }),
  };
}

export default async function ChangelogPage({ params }: Props) {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "Metadata" });
  const tNav = await getTranslations({ locale, namespace: "Nav" });
  const t = await getTranslations({ locale, namespace: "Changelog" });

  const entries = getChangelogData(locale);
  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: "long" });

  const itemListLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: tMeta("changelogTitle"),
    description: tMeta("changelogDescription"),
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    numberOfItems: entries.length,
    itemListElement: entries.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "CreativeWork",
        name: entry.title,
        description: entry.summary,
        datePublished: entry.date,
        keywords: entry.category,
      },
    })),
  };

  return (
    <div className="flex-1 pt-5 sm:pt-8 md:pt-16">
      <div className="mx-auto max-w-2xl space-y-6 px-4 pb-12 sm:px-0">
        <header className="space-y-2">
          <h1 className="font-pixel text-foreground text-lg font-bold tracking-wide sm:text-xl">
            {tMeta("changelogTitle")}
          </h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </header>

        <ol className="list-none space-y-8 pl-0">
          {entries.map((entry, index) => (
            <ChangelogItem
              categoryLabel={t(CATEGORY_LABEL_KEY[entry.category])}
              dateLabel={dateFormatter.format(new Date(entry.date))}
              entry={entry}
              key={`${entry.date}-${entry.title}`}
              showSeparator={index < entries.length - 1}
            />
          ))}
        </ol>

        <div className="pt-4 text-center">
          <Link className={linkVariants({ size: "sm" })} href="/">
            ← {tMeta("backToHome")}
          </Link>
        </div>

        <JsonLdScript
          data={breadcrumbJsonLd(locale, tNav("home"), {
            name: tMeta("changelogTitle"),
            path: "/changelog",
          })}
        />
        <JsonLdScript data={itemListLd} />
      </div>
    </div>
  );
}

function ChangelogItem({
  entry,
  dateLabel,
  categoryLabel,
  showSeparator,
}: {
  entry: ChangelogEntry;
  dateLabel: string;
  categoryLabel: string;
  showSeparator: boolean;
}) {
  return (
    <li>
      <article
        className="space-y-2"
        id={`${entry.date}-${slugify(entry.title)}`}
      >
        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <time dateTime={entry.date}>{dateLabel}</time>
          <span aria-hidden="true">·</span>
          <Badge variant={BADGE_VARIANT[entry.category]}>{categoryLabel}</Badge>
        </div>
        <h2 className="text-foreground text-base font-medium">{entry.title}</h2>
        <p className="text-muted-foreground text-sm">{entry.summary}</p>
        {entry.highlights && entry.highlights.length > 0 && (
          <ul className="text-muted-foreground ml-5 list-disc space-y-1 text-sm">
            {entry.highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </article>
      {showSeparator ? <Separator className="mt-8" /> : null}
    </li>
  );
}

const DIACRITICS_RE = /[̀-ͯ]/gu;
const NON_ALNUM_RE = /[^a-z0-9]+/gu;
const TRIM_DASH_RE = /^-+|-+$/gu;

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(DIACRITICS_RE, "")
    .replace(NON_ALNUM_RE, "-")
    .replace(TRIM_DASH_RE, "");
}
