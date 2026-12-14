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
declare const __SW_PAGES__: string[];

declare const self: ServiceWorkerGlobalScope;

/**
 * Pages are not precached: Serwist serves its precache before any other
 * route, so the locale redirect in proxy.ts and a new deploy would never
 * reach a visitor who is online. Instead the pages go to a cache of this
 * build, filled at install, that a navigation reads only when the network
 * fails. The cache is per build because a page links the chunks of its own
 * build, and only those are precached.
 */
const PAGES_CACHE = `pages-${__SW_VERSION__}`;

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
  runtimeCaching: [
    {
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        networkTimeoutSeconds: 4,
        plugins: [withoutQuery, new ExpirationPlugin({ maxEntries: 60 })],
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
    __SW_PAGES__.map(async (page) => {
      const response = await fetch(page, { cache: "reload" });
      // A redirected response can't answer a navigation, and the server
      // redirects by country only on "/", which the visitor's own first
      // visit caches anyway.
      if (response.ok && !response.redirected) {
        await cache.put(page, response);
      }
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
