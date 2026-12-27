import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { PAYMENT } from "./qr";

/** The generator on the home page, in Slovak. */
export function generator(page: Page) {
  const form = page.getByRole("region", {
    name: "Bezplatný generátor QR platby",
  });
  return {
    amount: form.getByLabel("Suma"),
    downloadPng: form.getByRole("button", { name: "Stiahnuť PNG" }),
    form,
    iban: form.getByLabel("IBAN alebo číslo účtu"),
    name: form.getByLabel("Meno príjemcu"),
    qr: form.getByRole("img", { name: "Platobný QR kód" }),
    vs: form.getByLabel("Variabilný symbol"),
  };
}

export async function openGenerator(page: Page, path = "/") {
  await page.goto(path);
  return generator(page);
}

export async function fillPayment(page: Page, payment = PAYMENT) {
  const fields = generator(page);
  await fields.iban.fill(payment.iban);
  await fields.name.fill(payment.name);
  await fields.amount.fill(payment.amount);
  await fields.vs.fill(payment.vs);
  await expect(fields.qr).toBeVisible();
  return fields;
}
