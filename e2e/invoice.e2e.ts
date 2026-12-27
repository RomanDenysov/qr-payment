import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { clearHistory, openHistory } from "./support/history";
import { readPdf } from "./support/pdf-text";
import { bytesOf, downloadBy, PAYMENT } from "./support/qr";
import { storedRows } from "./support/storage";

async function fillInvoice(page: Page) {
  const supplier = page.getByRole("region", { name: "Dodávateľ" });
  await supplier.getByLabel("Obchodné meno").fill(PAYMENT.name);
  await supplier.getByLabel("Ulica a číslo").fill("Hlavná 1");
  await supplier.getByLabel("PSČ a obec").fill("040 01 Košice");
  await supplier.getByLabel("IČO").fill("12345678");
  await supplier
    .getByLabel("Zápis v registri")
    .fill("Živnostenský register OÚ Košice, č. 820-12345");
  await supplier.getByLabel("IBAN").fill(PAYMENT.iban);
  await supplier.getByText("Nie", { exact: true }).click();

  const customer = page.getByRole("region", { name: "Odberateľ" });
  await customer.getByLabel("Obchodné meno").fill("Vzorová firma s.r.o.");
  await customer.getByLabel("Ulica a číslo").fill("Dlhá 12");
  await customer.getByLabel("PSČ a obec").fill("811 01 Bratislava");

  await page.getByLabel("Číslo faktúry").fill("2026-0013");
  await page.getByLabel("Dátum vystavenia").fill("2026-12-11");

  const items = page.getByRole("region", { name: "Položky" });
  await items.getByLabel("Popis položky 1").fill("Tvorba webovej stránky");
  await items.getByLabel("Množstvo, položka 1").fill("1,5");
  await items.getByLabel("Cena za MJ v EUR, položka 1").fill("800");
  await items.getByRole("button", { name: "Pridať položku" }).click();
  await items.getByLabel("Popis položky 2").fill("Doména");
  await items.getByLabel("Cena za MJ v EUR, položka 2").fill("19,99");
}

test("an invoice goes to PDF and history, and the next one gets the next number", async ({
  page,
}) => {
  // The suggested number restarts in a new year.
  await page.clock.setFixedTime(new Date("2026-12-14T10:00:00+01:00"));
  await page.goto("/");
  await page.getByRole("button", { name: "Vystaviť faktúru" }).click();
  await fillInvoice(page);

  const panel = page.getByRole("complementary", {
    name: "Náhľad a stiahnutie faktúry",
  });
  await expect(panel.getByText("Na faktúru ešte doplňte")).toBeHidden();
  const download = await downloadBy(page, () =>
    panel.getByRole("button", { name: "Stiahnuť faktúru PDF" }).click()
  );
  expect(download.suggestedFilename()).toBe("Faktura-2026-0013.pdf");
  const pdf = readPdf(await bytesOf(download));
  expect(pdf).toMatchObject({ images: 1, pages: 1, valid: true });
  // 1.5 x 800 + 1 x 19.99
  const lines = pdf.lines.map((line) => line.replaceAll("\u00A0", " "));
  expect(lines).toEqual(
    expect.arrayContaining([
      "Faktúra 2026-0013",
      PAYMENT.name,
      "Vzorová firma s.r.o.",
      "Tvorba webovej stránky",
      "1 219,99 EUR",
      "SK31 1200 0000 1987 4263 7541",
      "20260013",
      "11. 12. 2026",
      "25. 12. 2026",
      "Dodávateľ nie je platiteľ DPH.",
    ])
  );

  await expect.poll(() => storedRows(page, "payments")).toHaveLength(1);
  const rows = await openHistory(page);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Faktúra 2026-0013");
  await expect(rows).toContainText("Vzorová firma s.r.o.");
  await expect(rows).toContainText("20260013");

  await page.goto("/");
  await page.getByRole("button", { name: "Nová faktúra" }).click();
  await expect(page.getByLabel("Číslo faktúry")).toHaveValue("2026-0014");
  // The supplier stays, the customer does not.
  await expect(
    page.getByRole("region", { name: "Dodávateľ" }).getByText(PAYMENT.name)
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Odberateľ" }).getByLabel("Obchodné meno")
  ).toHaveValue("");

  // Clearing the history does not start the numbers over.
  await openHistory(page);
  await clearHistory(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Nová faktúra" }).click();
  await expect(page.getByLabel("Číslo faktúry")).toHaveValue("2026-0014");
});

test("a VAT payer gets no PDF and the reason", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Vystaviť faktúru" }).click();
  await fillInvoice(page);
  await page
    .getByRole("region", { name: "Dodávateľ" })
    .getByText("Áno", { exact: true })
    .click();
  const panel = page.getByRole("complementary", {
    name: "Náhľad a stiahnutie faktúry",
  });
  await expect(
    panel.getByRole("button", { name: "Stiahnuť faktúru PDF" })
  ).toBeHidden();
  await expect(panel.getByRole("link", { name: "OKfaktur" })).toHaveCount(2);
});
