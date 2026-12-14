/**
 * Asks the browser not to clear this site's storage when space runs low or
 * the site goes unvisited (Safari's 7 days). Chrome and Edge decide without
 * asking, Firefox asks the user, so it is called right after something worth
 * keeping happens: an invoice PDF, a pin, a backup, an installed app.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return false;
  }
  try {
    return (
      (await navigator.storage.persisted()) ||
      (await navigator.storage.persist())
    );
  } catch {
    return false;
  }
}
