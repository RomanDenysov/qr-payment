import type { BrowserContext } from "@playwright/test";
import { test as base, expect } from "@playwright/test";

interface Checks {
  /** Errors the page logged or threw, for the specs that expect none. */
  consoleErrors: string[];
  /** Runs in every test: the page does nothing its Content-Security-Policy forbids. */
  cspCheck: undefined;
}

/** Stands in for what only the hosted site has: Vercel's analytics script and the counters in Redis. */
export async function stubHosting(context: BrowserContext): Promise<void> {
  await context.route("**/_vercel/**", (route) =>
    route.fulfill({ body: "", contentType: "text/javascript" })
  );
  await context.route("**/api/v1/stats", (route) =>
    route.fulfill({ json: { api: 0, last30Days: 0, total: 0 } })
  );
}

export const test = base.extend<Checks>({
  consoleErrors: async ({ context }, use) => {
    const errors: string[] = [];
    context.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(`${message.text()} (${message.location().url})`);
      }
    });
    context.on("weberror", (webError) => {
      errors.push(webError.error().message);
    });
    await use(errors);
  },
  context: async ({ context }, use) => {
    await stubHosting(context);
    await use(context);
  },
  cspCheck: [
    async ({ context }, use) => {
      const violations: string[] = [];
      context.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) {
          violations.push(message.text());
        }
      });
      await use(undefined);
      expect(violations).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
