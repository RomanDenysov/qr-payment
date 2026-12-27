import type { BrowserContext } from "@playwright/test";
import { expect, stubHosting, test } from "./support/fixtures";
import { fillPayment, openGenerator } from "./support/generator";
import { bytesOf, PAYMENT, readBysquare, scan } from "./support/qr";

/** Everything the page sends out from now on: addresses with their bodies. */
function recordRequests(context: BrowserContext): string[] {
  const sent: string[] = [];
  context.on("request", (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ""}`);
  });
  return sent;
}

test("a shared link shows the same payment and never sends it to the server", async ({
  baseURL,
  browser,
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sent = recordRequests(context);
  await openGenerator(page);
  const { form } = await fillPayment(page);
  // The code follows typing after a pause; the summary under it says it has the last field.
  await expect(form.getByText(`VS ${PAYMENT.vs}`)).toBeVisible();
  await form.getByRole("button", { name: "Zdieľať link" }).click();
  const dialog = page.getByRole("dialog", { name: "Zdieľať platbu odkazom" });
  await dialog.getByRole("button", { name: "Kopírovať odkaz" }).click();
  await expect(page.getByText("Odkaz skopírovaný").first()).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const { hash, pathname, search } = new URL(link);
  expect({ pathname, search }).toEqual({ pathname: "/p", search: "" });
  const encoded = hash.replace("#d=", "");
  expect(encoded.length).toBeGreaterThan(20);

  const recipient = await browser.newContext({
    baseURL,
    locale: "sk-SK",
    serviceWorkers: "block",
  });
  await stubHosting(recipient);
  await recipient.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sentByRecipient = recordRequests(recipient);
  const shared = await recipient.newPage();
  await shared.goto(link);
  const main = shared.getByRole("main");
  await expect(main.getByText("SK31****7541")).toBeVisible();
  await expect(main.getByText("25.50 EUR")).toBeVisible();
  await expect(main.getByText(PAYMENT.name)).toBeVisible();
  await expect(main.getByText(PAYMENT.vs)).toBeVisible();

  const download = shared.waitForEvent("download");
  await main.getByRole("button", { name: "Stiahnuť" }).click();
  expect(
    readBysquare(await scan(shared, await bytesOf(await download)))
  ).toEqual({
    amount: 25.5,
    currency: "EUR",
    iban: PAYMENT.iban,
    name: "Jan Novak",
    vs: PAYMENT.vs,
  });
  await main.getByRole("button", { name: "Kopírovať", exact: true }).click();
  await expect(shared.getByText("QR kód skopírovaný")).toBeVisible();

  const everything = [...sent, ...sentByRecipient];
  expect(everything.length).toBeGreaterThan(10);
  const secrets = [
    PAYMENT.iban,
    PAYMENT.vs,
    encodeURIComponent(PAYMENT.name),
    encoded,
  ];
  expect(
    everything.filter((request) =>
      secrets.some((secret) => request.includes(secret))
    )
  ).toEqual([]);
  await recipient.close();
});

test("a damaged link says so", async ({ page }) => {
  await page.goto("/p#d=broken");
  await expect(
    page.getByText("Neplatný alebo poškodený odkaz na platbu.")
  ).toBeVisible();
});
