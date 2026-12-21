import { describe, expect, test } from "bun:test";
import { invoiceProblems, vatBlock } from "./invoice";
import { sampleInvoice } from "./sample";

describe("sampleInvoice", () => {
  for (const country of ["SK", "CZ"] as const) {
    test(`${country} sample is a complete invoice`, () => {
      const { invoice, payment } = sampleInvoice(country);
      expect(invoiceProblems(invoice)).toEqual([]);
      expect(vatBlock(invoice)).toBeNull();
      expect(payment.amount).toBeGreaterThan(0);
      expect(payment.format).toBe(country === "CZ" ? "spayd" : "bysquare");
    });
  }
});
