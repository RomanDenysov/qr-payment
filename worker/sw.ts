import type {
  PrecacheEntry,
  SerwistGlobalConfig,
  SerwistPlugin,
} from "serwist";
import { ExpirationPlugin, NetworkFirst, Serwist } from "serwist";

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
 * reach a visitor who is online. Instead the pages go to a cache of this
 * build, filled at install, that a navigation reads only when the network
 * fails or takes longer than 4 s. The cache is per build because a page
 * links the chunks of its own build, and only those are precached.
 */
const PAGES_CACHE = `pages-${__SW_VERSION__}`;

/** The language the page that registered the worker was in; its pages are cached. */
const LOCALE = new URL(self.location.href).searchParams.get("locale") ?? "";
const PAGES = __SW_PAGES__[LOCALE] ?? __SW_PAGES__.sk ?? [];

/**
 * Only a page itself is cached. A redirect (the locale redirect on "/") is
 * an opaque response a later visit must not replay under a query-less key.
 */
const onlyPages: SerwistPlugin = {
  cacheWillUpdate: ({ response }) =>
    Promise.resolve(
      response.status === 200 && response.type === "basic" ? response : null
    ),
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
        plugins: [
          withoutQuery,
          onlyPages,
          new ExpirationPlugin({ maxEntries: 60 }),
        ],
      }),
      matcher: ({ request, sameOrigin, url }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        !url.pathname.startsWith("/api/"),
    },
  ],
  skipWaiting: true,
});

/** The pages that must open offline, fetched fresh for this build. */
const cachePages = async () => {
  const cache = await caches.open(PAGES_CACHE);
  await Promise.all(
    PAGES.map(async (page) => {
      const response = await fetch(page, { cache: "reload" });
      if (!response.ok) {
        return;
      }
      // A followed redirect can't answer a navigation. proxy.ts sends a
      // Czech or English visitor from "/" to "/cs" or "/en", cached as pages
      // of their own, so "/" is kept as that redirect.
      await cache.put(
        page,
        response.redirected ? Response.redirect(response.url, 302) : response
      );
    })
  );
};

self.addEventListener("install", (event) => {
  event.waitUntil(cachePages());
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
