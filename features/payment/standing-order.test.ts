import { describe, expect, test } from "bun:test";
import { Periodicity } from "bysquare/pay";
import { BYSQUARE_CODES } from "./standing-order";

describe("standing order codes", () => {
  // The codes are written out so the form does not load bysquare; they must
  // stay the library's (spec Appendix A, Table 9).
  test("match bysquare's periodicity codes", () => {
    expect(Object.values(BYSQUARE_CODES).sort()).toEqual(
      Object.values(Periodicity).sort()
    );
    expect(BYSQUARE_CODES.monthly).toBe(Periodicity.Monthly);
    expect(BYSQUARE_CODES.bimonthly).toBe(Periodicity.Bimonthly);
    expect(BYSQUARE_CODES.biweekly).toBe(Periodicity.Biweekly);
  });
});
