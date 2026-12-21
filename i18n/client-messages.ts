import type { AbstractIntlMessages } from "next-intl";
import { getMessages } from "next-intl/server";

/**
 * Namespaces only server components read. They stay out of the client
 * provider, so a page's HTML does not carry every page's copy.
 */
const SERVER_ONLY = new Set([
  "Changelog",
  "Community",
  "Consent",
  "Footer",
  "Guide",
  "Guides",
  "HomeContent",
  "JsonLd",
  "Metadata",
  "NotFound",
  "Offline",
  "PrivacyPolicy",
  "Sepa",
  "Terms",
]);

/** Namespaces of one page's client islands, passed by that page with `pickMessages`. */
const PAGE_ONLY = new Set(["Backup", "Docs"]);

/** Messages for the root client provider: everything a client component may read on any page. */
export async function getClientMessages(): Promise<AbstractIntlMessages> {
  const messages = await getMessages();
  return Object.fromEntries(
    Object.entries(messages).filter(
      ([namespace]) => !(SERVER_ONLY.has(namespace) || PAGE_ONLY.has(namespace))
    )
  );
}

/**
 * Messages for a nested provider around one page's islands. A nested
 * provider replaces its parent's messages, so list every namespace the
 * islands under it read.
 */
export async function pickMessages(
  namespaces: readonly string[]
): Promise<AbstractIntlMessages> {
  const messages = await getMessages();
  return Object.fromEntries(
    namespaces.flatMap((namespace) =>
      namespace in messages ? [[namespace, messages[namespace]]] : []
    )
  );
}
