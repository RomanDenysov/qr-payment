/** Change the id to show a new announcement: one dismissed before won't hide it. */
export const ANNOUNCEMENT_ID = "invoice-history-offline";
export const ANNOUNCEMENT_STORAGE_KEY = `announcement-dismissed-${ANNOUNCEMENT_ID}`;

/**
 * Runs in <head> before the page paints: a dismissed banner is hidden by CSS
 * (`html[data-announcement-dismissed] [data-announcement]`) instead of
 * appearing after hydration and pushing the page down.
 */
export const ANNOUNCEMENT_SCRIPT = `try{localStorage.getItem(${JSON.stringify(ANNOUNCEMENT_STORAGE_KEY)})&&document.documentElement.setAttribute("data-announcement-dismissed","")}catch(e){}`;
