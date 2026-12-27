import type {
  PrecacheEntry,
  SerwistGlobalConfig,
  SerwistPlugin,
} from "serwist";
import { NetworkFirst, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Filled in at build time by app/serwist/[path]/route.ts: the app's
    // static files, public assets and the offline pages.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

// Defined at build time by app/serwist/[path]/route.ts.
declare const __SW_VERSION__: string;
declare const __SW_PAGES__: Record<string, string[]>;

declare const self: ServiceWorkerGlobalScope;

/**
 * Pages are not precached: Serwist serves its precache before any other
 * route, so the locale redirect in proxy.ts and a new deploy would never
 * reach a visitor who is online. Instead the pages of the languages in use
 * go to a cache of this build, which a navigation reads only when the
 * network fails or takes longer than 4 s. Only pages whose scripts this
 * worker precached are kept: a page from a newer deploy would load chunks
 * that are nowhere offline.
 */
const PAGES_CACHE = `pages-${__SW_VERSION__}`;

const localeOf = (pathname: string) =>
  ["cs", "en"].find(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)
  ) ?? "sk";

/** Navigations never write the cache: it holds only pages checked against this build. */
const readOnly: SerwistPlugin = {
  cacheWillUpdate: () => Promise.resolve(null),
};

/** One cache entry per page, whatever query a share link or campaign adds. */
const withoutQuery: SerwistPlugin = {
  cacheKeyWillBeUsed: ({ request }) => {
    const url = new URL(request.url);
    url.search = "";
    return Promise.resolve(url.href);
  },
};

const offlineFallback = (prefix: string, url: string) => ({
  matcher: ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    return (
      request.destination === "document" &&
      (prefix === "" ||
        pathname === prefix ||
        pathname.startsWith(`${prefix}/`))
    );
  },
  url,
});

const serwist = new Serwist({
  clientsClaim: true,
  fallbacks: {
    entries: [
      offlineFallback("/cs", "/cs/~offline"),
      offlineFallback("/en", "/en/~offline"),
      offlineFallback("", "/~offline"),
    ],
  },
  navigationPreload: true,
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    // Skew Protection adds ?dpl= to chunk URLs.
    ignoreURLParametersMatching: [/^utm_/u, /^fbclid$/u, /^dpl$/u],
  },
  runtimeCaching: [
    {
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        networkTimeoutSeconds: 4,
        plugins: [withoutQuery, readOnly],
      }),
      matcher: ({ request, sameOrigin, url }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        !url.pathname.startsWith("/api/"),
    },
  ],
  skipWaiting: true,
});

const SCRIPT_RE = /\/_next\/static\/[^"'\s\\]+\.(?:js|css)/gu;

/** Every script and style the page loads is in this worker's precache. */
const ofThisBuild = (html: string) =>
  [...html.matchAll(SCRIPT_RE)].every(
    ([url]) => serwist.getPrecacheKeyForUrl(url) !== undefined
  );

/**
 * Fetches and caches one page. True when the server answered for it with a
 * page of this build or a redirect to another language, false when not.
 */
const cachePage = async (cache: Cache, page: string) => {
  const response = await fetch(page, { cache: "reload" });
  if (!response.ok) {
    return false;
  }
  if (response.redirected) {
    // A followed redirect can't answer a navigation. proxy.ts sends a
    // Czech or English visitor from "/" to /cs or /en, cached as pages
    // of their own, so "/" is kept as that redirect.
    // Once a visitor picks a language, every page of the others answers so.
    await cache.put(page, Response.redirect(response.url, 302));
    return true;
  }
  if (!ofThisBuild(await response.clone().text())) {
    return false;
  }
  await cache.put(page, response);
  return true;
};

/**
 * Caches the offline pages of a language, fresh or only the missing ones. A
 * page that fails does not stop the others: the next page load asks for the
 * missing ones again. Returns how many pages were answered.
 */
const cachePages = async (locale: string, missingOnly: boolean) => {
  const cache = await caches.open(PAGES_CACHE);
  const cached = await Promise.all(
    (__SW_PAGES__[locale] ?? []).map(async (page) => {
      if (missingOnly && (await cache.match(page))) {
        return false;
      }
      try {
        return await cachePage(cache, page);
      } catch (error) {
        console.warn(`[sw] ${page} was not cached:`, error);
        return false;
      }
    })
  );
  return cached.filter(Boolean).length;
};

/** The languages of open tabs and of the pages older builds kept offline. */
const localesInUse = async () => {
  const windows = await self.clients.matchAll({
    includeUncontrolled: true,
    type: "window",
  });
  const cached = await Promise.all(
    (await caches.keys())
      .filter((key) => key.startsWith("pages-"))
      .map(async (key) => (await caches.open(key)).keys())
  );
  const paths = [
    ...windows.map((client) => new URL(client.url).pathname),
    // "/" is in every language's list, so it says nothing.
    ...cached
      .flat()
      .map((request) => new URL(request.url).pathname)
      .filter((path) => path !== "/"),
  ];
  const locales = new Set(paths.map(localeOf));
  return locales.size > 0 ? [...locales] : ["sk"];
};

/**
 * Activating deletes the pages of the older build, so a worker that got no
 * page of a language in use fails its install: the older worker stays with
 * its pages, and the browser tries again on a later visit.
 */
const cachePagesForInstall = async () => {
  const locales = await localesInUse();
  const counts = await Promise.all(
    locales.map((locale) => cachePages(locale, false))
  );
  const empty = locales.filter((_, index) => counts[index] === 0);
  if (empty.length > 0) {
    await caches.delete(PAGES_CACHE);
    throw new Error(`No offline page was cached for ${empty.join(", ")}`);
  }
};

self.addEventListener("install", (event) => {
  event.waitUntil(cachePagesForInstall());
});

// A page tells the worker its language on every load, so switching
// language also keeps the new one offline.
self.addEventListener("message", (event) => {
  const data = event.data as { locale?: unknown; type?: unknown } | null;
  if (data?.type === "cache-pages" && typeof data.locale === "string") {
    event.waitUntil(cachePages(data.locale, true));
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          // pages of older builds, and the cache of the old public/sw.js
          .filter(
            (key) =>
              (key.startsWith("pages-") && key !== PAGES_CACHE) ||
              key === "offline-v1"
          )
          .map((key) => caches.delete(key))
      )
    )
  );
});

serwist.addEventListeners();
