import withBundleAnalyzer from "@next/bundle-analyzer";
import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/**
 * Pages are prerendered, so scripts can't carry a nonce and 'unsafe-inline'
 * has to stay. What the policy does is keep injected code from sending data
 * out: requests, images and forms go to this origin only. data: and blob:
 * are the QR images and files the browser makes itself; fetch() reads QR
 * data URLs when it copies or shares them.
 */
function contentSecurityPolicy(): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", "data:"],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "frame-src": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  if (process.env.NODE_ENV === "development") {
    // React's debugging needs eval; Vercel Analytics loads its debug script
    // from this host; hot reload uses a WebSocket.
    directives["script-src"].push(
      "'unsafe-eval'",
      "https://va.vercel-scripts.com"
    );
    directives["connect-src"].push("ws:");
  }

  if (process.env.VERCEL_ENV === "preview") {
    // The Vercel Toolbar, which only preview deployments show
    directives["script-src"].push("https://vercel.live");
    directives["style-src"].push("https://vercel.live");
    directives["img-src"].push("https://vercel.live", "https://vercel.com");
    directives["font-src"].push(
      "https://vercel.live",
      "https://assets.vercel.com"
    );
    directives["connect-src"].push(
      "https://vercel.live",
      "wss://ws-us3.pusher.com"
    );
    directives["frame-src"] = ["https://vercel.live"];
  }

  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

/** Device features the app never asks for. Clipboard and share stay on. */
const PERMISSIONS_POLICY = [
  "accelerometer",
  "camera",
  "display-capture",
  "geolocation",
  "gyroscope",
  "hid",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "serial",
  "usb",
]
  .map((feature) => `${feature}=()`)
  .join(", ");

const nextConfig: NextConfig = {
  cacheComponents: false,
  typedRoutes: true,
  reactCompiler: true,
  experimental: {
    // Rust port of the React Compiler, runs inside Turbopack instead of Babel.
    turbopackRustReactCompiler: true,
    optimizeCss: true,
    optimizePackageImports: [
      "@tabler/icons-react",
      "sonner",
      "react-hook-form",
      "zod",
    ],
  },
  // The FAQ moved onto the homepage; keep the old URLs working.
  async redirects() {
    return [
      { source: "/faq", destination: "/#faq", permanent: true },
      {
        source: "/:locale(cs|en)/faq",
        destination: "/:locale#faq",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(),
          },
          {
            key: "Permissions-Policy",
            value: PERMISSIONS_POLICY,
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
        ],
      },
      {
        // The service worker, built by app/serwist/[path]/route.ts
        source: "/serwist/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
})(withNextIntl(withSerwist(nextConfig)));
