import { expect, test } from "./support/fixtures";

const HOME = [
  { heading: "QR kód na platbu", lang: "sk", path: "/" },
  { heading: "QR kód pro platbu", lang: "cs", path: "/cs" },
  { heading: "Payment QR code", lang: "en", path: "/en" },
];

for (const { heading, lang, path } of HOME) {
  test(`the ${lang} home page is in its language`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(
      page.getByRole("heading", { level: 1, name: heading })
    ).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `https://qr-platby.com${path === "/" ? "" : path}`
    );
  });
}

test.describe("a visitor with a Czech browser", () => {
  test.use({ locale: "cs-CZ" });

  test("goes from / to the Czech page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL("/cs");
  });

  test("starts with the Czech format on the first visit", async ({ page }) => {
    await page.goto("/cs");
    await expect(page.getByText("Formát: QR SPAYD")).toBeVisible();
  });
});

const ROUTES = [
  "/",
  "/studio",
  "/bulk",
  "/historia",
  "/citacka-qr-platby",
  "/docs",
  "/navody",
  "/ako-vytvorit-qr-kod-na-platbu",
  "/sepa-qr-kod-generator",
  "/changelog",
  "/ochrana-udajov",
  "/podmienky",
  "/cs",
  "/cs/historie",
  "/en",
  "/en/payment-qr-code-reader",
];

for (const route of ROUTES) {
  test(`${route} loads without console errors`, async ({
    consoleErrors,
    page,
  }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Late chunks and hydration, where most errors come from.
    await page.waitForLoadState("networkidle");
    expect(consoleErrors).toEqual([]);
  });
}
