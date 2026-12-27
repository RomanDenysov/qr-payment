import { expect, test } from "./support/fixtures";
import { fillPayment, generator, openGenerator } from "./support/generator";
import { bytesOf, downloadBy, PAYMENT, readBysquare, scan } from "./support/qr";

test("the bar leads through the missing fields to the download", async ({
  page,
}) => {
  await openGenerator(page);
  const { iban, name } = generator(page);
  const bar = page.getByRole("region", { name: "QR kód: ďalší krok" });

  await bar.getByRole("button", { name: "Zadať IBAN" }).click();
  await expect(iban).toBeFocused();
  await iban.fill(PAYMENT.iban);

  // The open list of saved IBANs hides the rest of the page from assistive technology, not from a tap.
  const next = { includeHidden: true, name: "Zadať príjemcu" };
  await page.getByRole("button", next).click();
  await expect(name).toBeFocused();
  await name.fill(PAYMENT.name);

  const button = bar.getByRole("button", { name: "Stiahnuť" });
  const download = await downloadBy(page, () => button.click());
  expect(readBysquare(await scan(page, await bytesOf(download)))).toMatchObject(
    { iban: PAYMENT.iban, name: "Jan Novak" }
  );
});

test("the strip on top enlarges the code and then steps aside", async ({
  page,
}) => {
  await openGenerator(page);
  const { downloadPng, iban } = await fillPayment(page);
  await iban.scrollIntoViewIfNeeded();
  const strip = page.getByRole("button", { name: "Zobraziť QR kód vo veľkom" });
  await strip.click();
  await expect(downloadPng).toBeInViewport();
  await expect(strip).toBeHidden();
});

test("the bar takes the user to the error", async ({ page }) => {
  await openGenerator(page);
  const { iban, name } = generator(page);
  await iban.fill("SK3112000000198742637542");
  await name.fill(PAYMENT.name);
  const bar = page.getByRole("region", { name: "QR kód: ďalší krok" });
  await expect(bar.getByText("1 chyba vo formulári")).toBeVisible();
  await bar.getByRole("button", { name: "Ukázať chybu" }).click();
  await expect(iban).toBeFocused();
});

test("the page is no wider than the phone", async ({ page }) => {
  await openGenerator(page);
  await fillPayment(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
