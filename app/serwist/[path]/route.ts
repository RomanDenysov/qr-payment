import { createSerwistRoute } from "@serwist/turbopack";
import { getPathname } from "@/i18n/navigation";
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

const localized = (href: (typeof OFFLINE_PAGES)[number] | "/~offline") =>
  routing.locales.map((locale) => getPathname({ href, locale }));

// Each deploy caches its pages anew: they link the chunks of their own build.
const version = process.env.VERCEL_GIT_COMMIT_SHA ?? crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    additionalPrecacheEntries: [
      ...localized("/~offline"),
      "/manifest.webmanifest",
    ].map((url) => ({ revision: version, url })),
    esbuildOptions: {
      define: {
        __SW_PAGES__: JSON.stringify(OFFLINE_PAGES.flatMap(localized)),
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
