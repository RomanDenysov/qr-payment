import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { fillPayment, generator, openGenerator } from "./support/generator";
import { clearHistory, openHistory } from "./support/history";
import { bytesOf, downloadBy, PAYMENT } from "./support/qr";
import { storedRows } from "./support/storage";

const CSV_NAME = /\.csv$/u;
const BACKUP_NAME = /^qr-platby-zaloha-\d{4}-\d{2}-\d{2}\.json$/u;

/** A payment is saved when its code leaves the page. */
async function savePayment(page: Page) {
  await openGenerator(page);
  const { downloadPng } = await fillPayment(page);
  await downloadBy(page, () => downloadPng.click());
  await expect.poll(() => storedRows(page, "payments")).toHaveLength(1);
}

test("a downloaded payment is in history, exports to CSV and opens again", async ({
  page,
}) => {
  await savePayment(page);
  const rows = await openHistory(page);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(PAYMENT.name);
  await expect(rows).toContainText(PAYMENT.vs);

  await page.getByRole("checkbox", { name: "Vybrať všetky" }).click();
  await expect(page.getByText("1 vybraný")).toBeVisible();
  const download = await downloadBy(page, () =>
    page.getByRole("button", { name: "Exportovať CSV" }).click()
  );
  expect(download.suggestedFilename()).toMatch(CSV_NAME);
  const [header, line, ...rest] = (await bytesOf(download))
    .toString("utf8")
    .trim()
    .split("\r\n");
  expect(header).toContain("iban");
  expect(rest).toEqual([]);
  for (const value of [PAYMENT.iban, PAYMENT.name, PAYMENT.vs]) {
    expect(line).toContain(value);
  }

  await rows.getByRole("button", { name: "Otvoriť" }).click();
  await expect(generator(page).vs).toHaveValue(PAYMENT.vs);
});

test("a cleared history stays empty after a reload", async ({ page }) => {
  await savePayment(page);
  await openHistory(page);
  await clearHistory(page);
  await page.reload();
  await expect(page.getByText("Zatiaľ žiadna história")).toBeVisible();
});

test("a backup brings the history back after it was cleared", async ({
  page,
}) => {
  await savePayment(page);
  const rows = await openHistory(page);
  await expect(rows).toHaveCount(1);
  const download = await downloadBy(page, () =>
    page.getByRole("button", { name: "Uložiť zálohu" }).click()
  );
  expect(download.suggestedFilename()).toMatch(BACKUP_NAME);
  const file = await readFile(await download.path());
  expect(JSON.parse(file.toString("utf8"))).toMatchObject({
    app: "qr-platby.com",
    history: [{ iban: PAYMENT.iban, variableSymbol: PAYMENT.vs }],
  });
  await clearHistory(page);

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Načítať zálohu" }).click(),
  ]);
  await chooser.setFiles({
    buffer: file,
    mimeType: "application/json",
    name: download.suggestedFilename(),
  });
  await expect(page.getByText("Pribudli platby: 1")).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(PAYMENT.name);
  await expect(rows).toContainText(PAYMENT.vs);
});

test("a file that is not a backup changes nothing", async ({ page }) => {
  await savePayment(page);
  const rows = await openHistory(page);
  await expect(rows).toHaveCount(1);
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Načítať zálohu" }).click(),
  ]);
  await chooser.setFiles({
    buffer: Buffer.from('{"name":"something else"}'),
    mimeType: "application/json",
    name: "other.json",
  });
  await expect(
    page.getByText("Tento súbor nie je záloha z QR Platby.")
  ).toBeVisible();
  await expect(rows).toHaveCount(1);
});
