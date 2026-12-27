import { readFile } from "node:fs/promises";
import type { Download, Page } from "@playwright/test";
import { decode } from "bysquare/pay";
import jsQR from "jsqr";
import { expect } from "./fixtures";

/** A neutral payment every spec can use. The IBAN is a made-up one from public examples. */
export const PAYMENT = {
  amount: "25,50",
  iban: "SK3112000000198742637541",
  name: "Ján Novák",
  vs: "1234567890",
};

export async function bytesOf(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

/** Clicks and returns the file that the click saves. */
export async function downloadBy(
  page: Page,
  click: () => Promise<void>
): Promise<Download> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    click(),
  ]);
  return download;
}

/** Scans an image (PNG or SVG) the way a banking app would and returns the text in its code. */
export async function scan(
  page: Page,
  image: Buffer,
  type = "image/png"
): Promise<string> {
  // The browser opens the image, so the tests need no decoder of their own.
  const pixels = await page.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      // A quiet zone around the code, as on paper.
      const margin = 40;
      const canvas = document.createElement("canvas");
      canvas.width = img.width + margin * 2;
      canvas.height = img.height + margin * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas not supported");
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, margin, margin);
      const { data, height, width } = ctx.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      );
      let binary = "";
      for (let index = 0; index < data.length; index += 0x80_00) {
        binary += String.fromCharCode(...data.subarray(index, index + 0x80_00));
      }
      return { base64: btoa(binary), height, width };
    },
    `data:${type};base64,${image.toString("base64")}`
  );
  const code = jsQR(
    new Uint8ClampedArray(Buffer.from(pixels.base64, "base64")),
    pixels.width,
    pixels.height
  );
  expect(code, "a QR code that scans").not.toBeNull();
  return code?.data ?? "";
}

/** What a PAY by square code pays, read by the reference library. */
export function readBysquare(text: string) {
  const { payments } = decode(text);
  expect(payments).toHaveLength(1);
  const [payment] = payments;
  return {
    amount: payment.amount,
    currency: payment.currencyCode,
    iban: payment.bankAccounts[0].iban,
    name: payment.beneficiary.name,
    vs: payment.variableSymbol,
  };
}
