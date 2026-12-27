import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { storedRows } from "./storage";

/** Opens the history page and returns its rows, without the header. */
export async function openHistory(page: Page) {
  await page.goto("/historia");
  return page
    .getByRole("table")
    .getByRole("row")
    .filter({
      has: page.getByRole("cell"),
    });
}

/** Clears the whole history through its confirmation. */
export async function clearHistory(page: Page) {
  await page.getByRole("button", { name: "Vymazať celú históriu" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Vymazať" })
    .click();
  await expect(page.getByText("Zatiaľ žiadna história")).toBeVisible();
  await expect.poll(() => storedRows(page, "payments")).toEqual([]);
}
