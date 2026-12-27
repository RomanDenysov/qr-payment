import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { fillPayment, generator, openGenerator } from "./support/generator";
import { storedRows } from "./support/storage";

const HISTORY_PAGE = /histor/u;
const QUOTA = "Zmeny sa neukladajú, v prehliadači došlo miesto";

/** IndexedDB refuses every write, as a full disk does, while `window.diskFull` is set. */
async function refuseWritesWhenFull(page: Page) {
  await page.addInitScript(() => {
    for (const method of ["add", "put"] as const) {
      const write = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        if ("diskFull" in window && window.diskFull) {
          throw new DOMException("No space left", "QuotaExceededError");
        }
        return write.apply(this, args);
      };
    }
  });
}

function setDiskFull(page: Page, full: boolean) {
  return page.evaluate((value) => {
    Object.assign(window, { diskFull: value });
  }, full);
}

test("a full disk is reported until a change is saved again", async ({
  page,
}) => {
  await refuseWritesWhenFull(page);
  await openGenerator(page);
  await fillPayment(page);
  await expect.poll(() => storedRows(page, "drafts")).toHaveLength(1);
  await expect(page.getByText(QUOTA)).toBeHidden();

  await setDiskFull(page, true);
  await generator(page).vs.fill("111");
  await expect(page.getByText(QUOTA)).toBeVisible();

  await setDiskFull(page, false);
  await generator(page).vs.fill("222");
  await expect(page.getByText(QUOTA)).toBeHidden();
  await page.reload();
  await expect(generator(page).vs).toHaveValue("222");
});

for (const { backup, path, title } of [
  {
    backup: "uložte zálohu",
    path: "/sk",
    title: "Prehliadač nedovolí ukladať údaje",
  },
  {
    backup: "uložte zálohu",
    path: "/cs",
    title: "Prohlížeč nedovolí ukládat údaje",
  },
  {
    backup: "save a backup",
    path: "/en",
    title: "The browser does not allow saving data",
  },
]) {
  test(`${path} says when the browser blocks storage and links to the backup`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException("Storage is blocked", "SecurityError");
      };
    });
    await page.goto(path);
    const notice = page.getByRole("alert").filter({ hasText: title });
    await expect(notice).toBeVisible();
    await notice.getByRole("link", { name: backup }).click();
    await expect(page).toHaveURL(HISTORY_PAGE);
    await expect(page.getByText(title)).toBeVisible();
  });
}
