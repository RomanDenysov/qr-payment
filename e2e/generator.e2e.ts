import { expect, test } from "./support/fixtures";
import { fillPayment, generator, openGenerator } from "./support/generator";
import { bytesOf, downloadBy, PAYMENT, readBysquare, scan } from "./support/qr";
import { storedRows } from "./support/storage";

const EUR_AMOUNT = 25.5;

test("PAY by square: the downloaded PNG pays what was typed", async ({
  page,
}) => {
  await openGenerator(page);
  const { downloadPng } = await fillPayment(page);
  const download = await downloadBy(page, () => downloadPng.click());
  expect(download.suggestedFilename()).toContain(".png");
  expect(readBysquare(await scan(page, await bytesOf(download)))).toEqual({
    amount: EUR_AMOUNT,
    currency: "EUR",
    iban: PAYMENT.iban,
    // The standard carries names without diacritics, for older banking apps.
    name: "Jan Novak",
    vs: PAYMENT.vs,
  });
});

test("a click right after typing sends the payment as it is now", async ({
  page,
}) => {
  await openGenerator(page);
  const { amount, downloadPng } = await fillPayment(page);
  await amount.focus();
  await amount.fill("99,90");
  const download = await downloadBy(page, () => downloadPng.click());
  const paid = readBysquare(await scan(page, await bytesOf(download)));
  expect(paid.amount).toBe(99.9);
});

test("typing over an amount reached with Tab replaces it", async ({ page }) => {
  await openGenerator(page);
  const { amount, name } = await fillPayment(page);
  await name.focus();
  await page.keyboard.press("Tab");
  await expect(amount).toBeFocused();
  await page.keyboard.type("99,90");
  await expect(amount).toHaveValue("99,90");
});

test("SPAYD follows a Czech IBAN and carries the same payment", async ({
  page,
}) => {
  await openGenerator(page);
  const { downloadPng, form } = await fillPayment(page, {
    ...PAYMENT,
    iban: "CZ6508000000192000145399",
  });
  await expect(form.getByText("(podľa IBAN CZ)")).toBeVisible();
  // The currency came with the format.
  await expect(form.getByRole("button", { name: "CZK" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  const download = await downloadBy(page, () => downloadPng.click());
  const fields = (await scan(page, await bytesOf(download))).split("*");
  expect(fields.slice(0, 2)).toEqual(["SPD", "1.0"]);
  expect(fields).toEqual(
    expect.arrayContaining([
      "ACC:CZ6508000000192000145399",
      "AM:25.50",
      "CC:CZK",
      `X-VS:${PAYMENT.vs}`,
    ])
  );
  const name = fields.find((field) => field.startsWith("RN:")) ?? "";
  expect(decodeURIComponent(name)).toBe(`RN:${PAYMENT.name}`);
});

test("EPC: chosen by hand, the code has the twelve lines of the standard", async ({
  page,
}) => {
  await openGenerator(page);
  const { downloadPng, form } = await fillPayment(page);
  await form.getByRole("button", { name: "Zmeniť" }).click();
  await form
    .getByRole("group", { name: "Formát QR platby" })
    .getByText("EPC")
    .click();
  await form.getByLabel("Referencia platby").fill("Faktúra 2026-0013");
  const download = await downloadBy(page, () => downloadPng.click());
  const lines = (await scan(page, await bytesOf(download))).split("\n");
  expect(lines.slice(0, 4)).toEqual(["BCD", "002", "1", "SCT"]);
  // EPC goes out in plain ASCII, which every bank's app reads.
  expect(lines[5]).toBe("Jan Novak");
  expect(lines[6]).toBe(PAYMENT.iban);
  expect(lines[7]).toBe("EUR25.50");
  expect(lines[10]).toBe("Faktura 2026-0013");
});

test("the SVG export scans to the same payment", async ({ page }) => {
  await openGenerator(page);
  const { form } = await fillPayment(page);
  await form.getByRole("button", { name: "Ďalšie formáty" }).click();
  const download = await downloadBy(page, () =>
    page.getByRole("menuitem", { name: "SVG" }).click()
  );
  const text = await scan(page, await bytesOf(download), "image/svg+xml");
  expect(readBysquare(text)).toMatchObject({
    amount: EUR_AMOUNT,
    iban: PAYMENT.iban,
  });
});

test("an invalid IBAN hides the QR and says why", async ({ page }) => {
  await openGenerator(page);
  const { downloadPng, form, iban, qr } = await fillPayment(page);
  // One digit changed: the length is right, the checksum is not.
  await iban.fill("SK3112000000198742637542");
  await page.keyboard.press("Tab");
  const error = form.getByRole("alert");
  await expect(error).toHaveText("Neplatný IBAN alebo číslo účtu");
  await expect(iban).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByRole("status")).toContainText("QR kód sme skryli");
  await expect(qr).toBeHidden();
  await expect(downloadPng).toBeHidden();

  await iban.fill(PAYMENT.iban);
  await page.keyboard.press("Tab");
  await expect(qr).toBeVisible();
  await expect(error).toBeHidden();
});

test("the draft survives a reload", async ({ page }) => {
  await openGenerator(page);
  await fillPayment(page);
  await expect
    .poll(() => storedRows(page, "drafts"))
    .toMatchObject([{ payment: { variableSymbol: PAYMENT.vs } }]);
  await page.reload();
  const { amount, iban, name, qr, vs } = generator(page);
  await expect(iban).toHaveValue("SK31 1200 0000 1987 4263 7541");
  await expect(name).toHaveValue(PAYMENT.name);
  await expect(amount).toHaveValue("25,50");
  await expect(vs).toHaveValue(PAYMENT.vs);
  await expect(qr).toBeVisible();
});

test("undo takes back the last change and redo repeats it", async ({
  page,
}) => {
  await openGenerator(page);
  const { form, vs } = await fillPayment(page);
  await form.getByRole("button", { name: "Späť" }).click();
  await expect(vs).toHaveValue("");
  await form.getByRole("button", { name: "Znova" }).click();
  await expect(vs).toHaveValue(PAYMENT.vs);
  await form.getByRole("button", { name: "Vymazať formulár" }).click();
  await expect(vs).toHaveValue("");
  await form.getByRole("button", { name: "Späť" }).click();
  await expect(vs).toHaveValue(PAYMENT.vs);
});
