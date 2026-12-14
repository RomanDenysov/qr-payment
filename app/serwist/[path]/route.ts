import { createSerwistRoute } from "@serwist/turbopack";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { routing } from "@/i18n/routing";

/**
 * Pages that open without a network: everything that works in the browser
 * alone. Docs, guides and legal pages need no offline copy; they fall back
 * to the offline page.
 */
const OFFLINE_PAGES = [
  "/",
  "/studio",
  "/bulk",
  "/historia",
  "/citacka-qr-platby",
  "/p",
] as const;

// "/" for every language: proxy.ts sends a Czech or English visitor from
// there to /cs or /en, and the worker keeps that redirect for offline starts.
const pagesOf = (locale: Locale) => [
  ...new Set([
    "/",
    ...OFFLINE_PAGES.map((href) => getPathname({ href, locale })),
  ]),
];

// A new value for every build: its pages link the chunks of that build. Not
// the commit SHA, which a redeploy of the same commit would reuse.
const version = crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    additionalPrecacheEntries: [
      ...routing.locales.map((locale) =>
        getPathname({ href: "/~offline", locale })
      ),
      "/manifest.webmanifest",
    ].map((url) => ({ revision: version, url })),
    esbuildOptions: {
      define: {
        // Per locale: the worker caches the pages of the language it was
        // registered from (?locale=), not all three.
        __SW_PAGES__: JSON.stringify(
          Object.fromEntries(
            routing.locales.map((locale) => [locale, pagesOf(locale)])
          )
        ),
        __SW_VERSION__: JSON.stringify(version),
      },
      // A classic worker, so registering it needs no { type: "module" }.
      format: "iife",
    },
    globIgnores: ["public/og-*.png"],
    globPatterns: [
      ".next/static/**/*.{js,css,woff2}",
      // Geist for the invoice PDF, the favicons and the app icons
      "public/fonts/*.ttf",
      "public/*.{png,ico,svg}",
    ],
    swSrc: "worker/sw.ts",
  });
