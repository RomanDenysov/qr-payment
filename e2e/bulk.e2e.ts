import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { readPdf } from "./support/pdf-text";
import { bytesOf, downloadBy, readBysquare, scan } from "./support/qr";
import { readZip } from "./support/zip";

const BYSQUARE_CSV = `iban,amount,variableSymbol,specificSymbol,constantSymbol,recipientName,paymentNote
SK31 1200 0000 1987 4263 7541,25.50,1234567890,,,Ján Novák,Platba za faktúru
SK31 1200 0000 1987 4263 7541,100.00,9876543210,1234,0308,Ján Novák,Nájomné január`;

async function upload(page: Page, csv: string | Buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Nahrajte CSV súbor" }).click(),
  ]);
  await chooser.setFiles({
    buffer: Buffer.from(csv),
    mimeType: "text/csv",
    name: "platby.csv",
  });
}

/** Generates the codes of the uploaded file and returns what each one scans to. */
async function generateAndScan(page: Page, count: number): Promise<string[]> {
  await page.getByRole("button", { name: `Generovať ${count} QR` }).click();
  await expect(
    page.getByText(`Vygenerovaných ${count} QR kódov`)
  ).toBeVisible();
  const download = await downloadBy(page, () =>
    page.getByRole("button", { name: "Stiahnuť ZIP" }).click()
  );
  const images = [...readZip(await bytesOf(download)).values()];
  return Promise.all(images.map((png) => scan(page, png)));
}

test("a CSV becomes a ZIP of codes and a PDF sheet", async ({ page }) => {
  await page.goto("/bulk");
  await upload(page, BYSQUARE_CSV);
  await expect(page.getByText("Platné: 2")).toBeVisible();
  const texts = await generateAndScan(page, 2);
  expect(texts.map(readBysquare)).toEqual([
    expect.objectContaining({ amount: 25.5, vs: "1234567890" }),
    expect.objectContaining({ amount: 100, vs: "9876543210" }),
  ]);

  const download = await downloadBy(page, () =>
    page.getByRole("button", { name: "Stiahnuť PDF" }).click()
  );
  expect(download.suggestedFilename()).toBe("qr-platby.pdf");
  const pdf = readPdf(await bytesOf(download));
  expect(pdf).toMatchObject({ images: 2, pages: 1, valid: true });
  expect(pdf.lines).toEqual(
    expect.arrayContaining(["25.50 EUR", "100.00 EUR"])
  );
});

test("a row with a wrong IBAN is shown and left out", async ({ page }) => {
  await page.goto("/bulk");
  await upload(
    page,
    `${BYSQUARE_CSV}\nSK31 1200 0000 1987 4263 7542,5.00,1,,,Ján Novák,`
  );
  await expect(page.getByText("Platné: 2")).toBeVisible();
  await expect(page.getByText("Neplatné: 1")).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Neplatný IBAN alebo číslo účtu" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Generovať 2 QR kódy" })
  ).toBeEnabled();
});

for (const format of ["PAY by square", "SPAYD", "EPC QR"]) {
  test(`every row of our own ${format} sample is valid`, async ({ page }) => {
    await page.goto("/bulk");
    const sample = await downloadBy(page, () =>
      page.getByRole("main").getByRole("button", { name: format }).click()
    );
    await upload(page, await bytesOf(sample));
    await expect(page.getByText("Platné: 2")).toBeVisible();
    await expect(page.getByText("Neplatné:")).toBeHidden();
  });
}

test("SPAYD rows in crowns are paid in crowns", async ({ page }) => {
  await page.goto("/bulk");
  await upload(
    page,
    `iban,amount,currency,variableSymbol,recipientName
CZ65 0800 0000 1920 0014 5399,480.50,CZK,1234567890,Jan Novak
CZ65 0800 0000 1920 0014 5399,20.00,EUR,1234567891,Jan Novak`
  );
  const [crowns, euros] = await generateAndScan(page, 2);
  expect(crowns.split("*")).toEqual(
    expect.arrayContaining(["AM:480.50", "CC:CZK"])
  );
  expect(euros.split("*")).toEqual(
    expect.arrayContaining(["AM:20.00", "CC:EUR"])
  );
});

test("the table and the PDF sheet name the currency the code pays", async ({
  page,
}) => {
  await page.goto("/bulk");
  await upload(
    page,
    `iban,amount,currency,recipientName
CZ65 0800 0000 1920 0014 5399,480.50,CZK,Jan Novak`
  );
  await generateAndScan(page, 1);
  const download = await downloadBy(page, () =>
    page.getByRole("button", { name: "Stiahnuť PDF" }).click()
  );
  const { lines } = readPdf(await bytesOf(download));
  expect(lines.find((line) => line.startsWith("480.50"))).toContain("CZK");
  await expect(page.getByRole("cell", { name: "480.50" })).toContainText("CZK");
});

test("an amount with a decimal comma keeps its cents", async ({ page }) => {
  await page.goto("/bulk");
  await upload(
    page,
    `iban;amount;variableSymbol;recipientName
SK31 1200 0000 1987 4263 7541;1,50;1234567890;Ján Novák`
  );
  const [text] = await generateAndScan(page, 1);
  expect(readBysquare(text).amount).toBe(1.5);
});
