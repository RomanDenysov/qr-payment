/// <reference types="bun" />

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import QRCodeStyling from "qr-code-styling";
import { createPaymentFormSchema } from "@/features/payment/schema";
import { decodePayload } from "@/features/reader/decode-payload";
import { generateBulkQR } from "./bulk-generator";
import { SAMPLE_CSV } from "./components/sample-csv";
import type { CsvRow } from "./csv-parser";
import { parseCsv } from "./csv-parser";

const t = (key: string) => key;
const schema = createPaymentFormSchema(t);
const BRANDING = {
  bgColor: "#ffffff",
  centerText: "",
  fgColor: "#000000",
  logo: null,
};

/** Stands in for the browser: the "image" is the text that went into the QR. */
class FakeFileReader {
  onload: (() => void) | null = null;
  result: string | null = null;
  readAsDataURL(blob: Blob) {
    blob.text().then((text) => {
      this.result = text;
      this.onload?.();
    });
  }
}

const originalFileReader = globalThis.FileReader;
const originalWindow = globalThis.window;
let spies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  globalThis.FileReader = FakeFileReader as unknown as typeof FileReader;
  globalThis.window = {} as typeof window;
  const { prototype } = QRCodeStyling;
  spies = [
    // The canvas drawing that the constructor starts.
    spyOn(prototype, "update").mockImplementation(() => undefined),
    spyOn(prototype, "getRawData").mockImplementation(function draw(
      this: QRCodeStyling
    ) {
      return Promise.resolve(new Blob([this._options.data]));
    }),
  ];
});

afterEach(() => {
  globalThis.FileReader = originalFileReader;
  globalThis.window = originalWindow;
  for (const spy of spies) {
    spy.mockRestore();
  }
});

async function generate(csv: string) {
  const parsed = await parseCsv(new Blob([csv]), schema, t);
  return generateBulkQR(
    parsed.map((p) => p.row),
    BRANDING
  );
}

test("crowns from the sample stay crowns in the QR", async () => {
  const { errors, results } = await generate(SAMPLE_CSV.spayd);
  expect(errors).toEqual([]);
  expect(results.map((r) => r.dataUrl)).toEqual([
    "SPD*1.0*ACC:CZ6508000000192000145399*AM:480.50*CC:CZK*RN:Jan Novak*MSG:Platba za fakturu*X-VS:1234567890",
    "SPD*1.0*ACC:CZ5508000000001234567899*AM:1500.00*CC:CZK*RN:Eva Svobodova*MSG:Najemne unor*X-VS:9876543210*X-SS:1234*X-KS:0308",
  ]);
  expect(results[0]).toMatchObject({
    amount: 480.5,
    currency: "CZK",
    filename: "qr_1_5399_480_50.png",
    rowNumber: 1,
  });
});

test("the other samples generate too", async () => {
  for (const format of ["bysquare", "epc"] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: one file after the other, as in the app
    const { errors, results } = await generate(SAMPLE_CSV[format]);
    expect(errors).toEqual([]);
    expect(decodePayload(results[0].dataUrl)).toMatchObject({
      ok: true,
      payment: { amount: 25.5, currency: "EUR", format },
    });
  }
});

test("a row that fails does not stop the others", async () => {
  const log = spyOn(console, "error").mockImplementation(() => undefined);
  const row: CsvRow = {
    amount: 1,
    currency: "EUR",
    format: "bysquare",
    iban: "SK3112000000198742637541",
    recipientName: "Jan",
    rowNumber: 1,
  };
  const progress: number[] = [];
  const { errors, results } = await generateBulkQR(
    [
      { ...row, iban: "SK00" },
      { ...row, rowNumber: 2 },
      { ...row, rowNumber: 3 },
    ],
    BRANDING,
    ({ current }) => progress.push(current)
  );
  log.mockRestore();
  expect(errors.map((e) => e.rowNumber)).toEqual([1]);
  expect(results.map((r) => r.rowNumber)).toEqual([2, 3]);
  expect(progress).toEqual([1, 2, 3]);
});
