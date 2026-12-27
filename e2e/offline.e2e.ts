import { expect, test } from "./support/fixtures";
import { fillPayment, openGenerator } from "./support/generator";
import { bytesOf, downloadBy, PAYMENT, readBysquare, scan } from "./support/qr";

test.use({ serviceWorkers: "allow" });

test("the generator opens offline and still makes a code", async ({
  context,
  page,
}) => {
  await page.goto("/");
  // The worker is active once it has stored the offline pages, and controls this page after that.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);

  await openGenerator(page);
  const { downloadPng } = await fillPayment(page);
  const download = await downloadBy(page, () => downloadPng.click());
  expect(readBysquare(await scan(page, await bytesOf(download)))).toMatchObject(
    { amount: 25.5, iban: PAYMENT.iban }
  );

  // A page with no offline copy says why it does not open.
  await page.goto("/docs");
  await expect(
    page.getByRole("heading", { name: "Ste offline" })
  ).toBeVisible();
});
