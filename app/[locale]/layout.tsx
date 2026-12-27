import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Analytics } from "@/components/analytics";
import { ANNOUNCEMENT_SCRIPT } from "@/components/announcement";
import { AnnouncementBanner } from "@/components/announcement-banner";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { SaveProblemNotice } from "@/components/save-problem-notice";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { WebMcpProvider } from "@/features/webmcp/webmcp-provider";
import { getClientMessages } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import {
  getAlternateOgLocales,
  getAlternates,
  getOgLocale,
  localePath,
} from "@/lib/seo";
import { JsonLd } from "./json-ld";

import "../globals.css";

interface Props {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    metadataBase: new URL("https://qr-platby.com"),
    title: {
      default: t("title"),
      template: "%s | QR Platby",
    },
    description: t("description"),
    keywords: t("keywords").split(", "),
    authors: [
      { name: "Roman Denysov", url: "https://github.com/RomanDenysov" },
    ],
    creator: "Roman Denysov",
    publisher: "QR Platby",
    applicationName: "QR Platby",
    generator: "Next.js",
    referrer: "origin-when-cross-origin" as const,
    formatDetection: { telephone: false, email: false, address: false },
    openGraph: {
      type: "website" as const,
      locale: getOgLocale(locale),
      url: localePath(locale, ""),
      siteName: "QR Platby",
      title: t("title"),
      description: t("ogDescription"),
      images: [
        {
          url: "/og-qr-payments.png",
          width: 1200,
          height: 630,
          alt: t("title"),
        },
      ],
      alternateLocales: getAlternateOgLocales(locale),
    },
    twitter: {
      card: "summary_large_image" as const,
      site: "@qr_platby",
      title: t("title"),
      description: t("twitterDescription"),
      images: [{ url: "/og-qr-payments.png", alt: t("title") }],
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon.svg", type: "image/svg+xml" },
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
        { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large" as const,
        "max-snippet": -1,
      },
    },
    alternates: getAlternates(locale),
    verification: {
      google: "fdbFmzG3Hzf6pZiMA9kWUnywwtYSaivcvhHEsDnA50E",
    },
    other: {
      "api-endpoint": "https://qr-platby.com/api/v1/qr",
      "api-docs": "https://qr-platby.com/api/v1/qr",
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  return (
    <html
      className={`dark ${GeistSans.variable} ${GeistMono.variable}`}
      lang={locale}
      suppressHydrationWarning
    >
      <head>
        <link href="https://va.vercel-scripts.com" rel="dns-prefetch" />
        <link href="/openapi.json" rel="describedby" type="application/json" />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static inline script that hides a dismissed announcement before paint
          dangerouslySetInnerHTML={{ __html: ANNOUNCEMENT_SCRIPT }}
        />
      </head>
      <body className="relative flex min-h-screen flex-col">
        <SkipLink />
        <NextIntlClientProvider messages={await getClientMessages()}>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            disableTransitionOnChange
            enableSystem
          >
            <Header />
            <div className="mx-auto flex w-full max-w-[1120px] grow flex-col px-4 md:px-8">
              <AnnouncementBanner />
              <SaveProblemNotice />
              <main className="grow" id="main-content">
                {children}
              </main>
              <Footer />
            </div>
            <JsonLd />
            <Toaster />
            <Analytics />
            <WebMcpProvider />
          </ThemeProvider>
        </NextIntlClientProvider>
        {process.env.NODE_ENV === "production" && (
          <script
            // biome-ignore lint/security/noDangerouslySetInnerHtml: static inline service worker registration
            dangerouslySetInnerHTML={{
              __html:
                // The page's language tells the worker which pages to keep offline.
                'if("serviceWorker"in navigator)addEventListener("load",function(){var w=navigator.serviceWorker;w.register("/serwist/sw.js",{scope:"/"}).then(function(){return w.ready}).then(function(r){r.active&&r.active.postMessage({type:"cache-pages",locale:document.documentElement.lang})}).catch(function(){})})',
            }}
          />
        )}
      </body>
    </html>
  );
}

async function SkipLink() {
  const t = await getTranslations("Nav");
  return (
    <a
      className="focus:bg-background focus:text-foreground focus:ring-ring sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-none focus:px-4 focus:py-2 focus:ring-2"
      href="#main-content"
    >
      {t("skipToContent")}
    </a>
  );
}
