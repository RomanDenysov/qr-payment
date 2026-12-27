import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { fillPayment, generator, openGenerator } from "./support/generator";
import { bytesOf, downloadBy, PAYMENT } from "./support/qr";
import { storedRows } from "./support/storage";

async function uploadImage(page: Page, buffer: Buffer) {
  await page.goto("/citacka-qr-platby");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page
      .getByRole("button", { name: "Vyberte alebo pretiahnite obrázok" })
      .click(),
  ]);
  await chooser.setFiles({ buffer, mimeType: "image/png", name: "qr.png" });
}

test("an uploaded QR image shows its payment and opens in the generator", async ({
  page,
}) => {
  await openGenerator(page);
  const { downloadPng, form } = await fillPayment(page);
  const download = await downloadBy(page, () => downloadPng.click());
  const image = await bytesOf(download);
  // An empty form, so what opens below comes from the image.
  await form.getByRole("button", { name: "Vymazať formulár" }).click();
  await expect
    .poll(() => storedRows(page, "drafts"))
    .toMatchObject([{ payment: { iban: "" } }]);

  await uploadImage(page, image);
  const main = page.getByRole("main");
  await expect(main.getByText(PAYMENT.iban)).toBeVisible();
  await expect(main.getByText("25.50 EUR")).toBeVisible();
  await expect(main.getByText(PAYMENT.vs)).toBeVisible();
  await expect(main.getByText("Jan Novak")).toBeVisible();

  await main.getByRole("button", { name: "Otvoriť v generátore" }).click();
  const { amount, iban, vs } = generator(page);
  await expect(iban).toHaveValue("SK31 1200 0000 1987 4263 7541");
  await expect(amount).toHaveValue("25,50");
  await expect(vs).toHaveValue(PAYMENT.vs);
});

test("an image without a code says so", async ({ page }) => {
  await page.goto("/citacka-qr-platby");
  const photo = await page.screenshot({
    clip: { height: 200, width: 200, x: 0, y: 0 },
  });
  await uploadImage(page, photo);
  await expect(page.getByText("Na obrázku sme nenašli QR kód.")).toBeVisible();
});

test("a pasted SPAYD text with a wrong IBAN warns before paying", async ({
  page,
}) => {
  await page.goto("/citacka-qr-platby");
  await page
    .getByLabel("Alebo vložte text z QR kódu")
    .fill("SPD*1.0*ACC:CZ6508000000192000145398*AM:480.50*CC:CZK");
  await page.getByRole("button", { exact: true, name: "Prečítať" }).click();
  await expect(page.getByText("480.50 CZK")).toBeVisible();
  await expect(page.getByText("IBAN nesedí kontrolným súčtom.")).toBeVisible();
});

test("a payment in euros opened on a Czech first visit stays in euros", async ({
  page,
}) => {
  await page.goto("/cs/ctecka-qr-plateb");
  await page
    .getByLabel("Nebo vložte text z QR kódu")
    .fill(
      "BCD\n002\n1\nSCT\n\nJan Novak\nSK3112000000198742637541\nEUR25.50\n\n\nTest"
    );
  await page.getByRole("button", { exact: true, name: "Přečíst" }).click();
  await page.getByRole("button", { name: "Otevřít v generátoru" }).click();
  await expect(page.getByText("Formát: EPC")).toBeVisible();
  await expect
    .poll(() => storedRows(page, "drafts"))
    .toMatchObject([
      { payment: { amount: 25.5, currency: "EUR", format: "epc" } },
    ]);
});
