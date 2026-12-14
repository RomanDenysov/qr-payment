import { beforeEach, describe, expect, test } from "bun:test";
import { EMPTY_PAYMENT, emptyDraft } from "./draft";
import { draftStore } from "./draft-store";

const SK = "SK3112000000198742637541";
const CZ = "CZ6508000000192000145399";
const DE = "DE89370400440532013000";

const actions = () => draftStore.getState().actions;
const draft = () => draftStore.getState().draft;

describe("the format follows the IBAN", () => {
  beforeEach(() => {
    draftStore.setState({ draft: emptyDraft("bysquare", "EUR"), touched: {} });
  });

  test("a Slovak IBAN after a Czech default gives PAY by square in euro", () => {
    actions().setFormat("spayd", false);
    expect(draft().data.currency).toBe("CZK");
    actions().setIban(SK);
    expect(draft().data.format).toBe("bysquare");
    expect(draft().data.currency).toBe("EUR");
  });

  test("Czech and other IBANs pick SPAYD and EPC", () => {
    actions().setIban(CZ);
    expect(draft().data.format).toBe("spayd");
    actions().setIban(DE);
    expect(draft().data.format).toBe("epc");
  });

  test("a picked format stays for the payment, Clear form starts over", () => {
    actions().chooseFormat("epc");
    actions().setIban(SK);
    expect(draft().data.format).toBe("epc");
    actions().clear();
    actions().setIban(SK);
    expect(draft().data.format).toBe("bysquare");
  });

  test("a currency set for PAY by square survives an IBAN from SK", () => {
    actions().setFields({ currency: "CZK" });
    actions().setIban(SK);
    expect(draft().data.currency).toBe("CZK");
  });

  test("a loaded payment keeps its format only when the IBAN suggests another", () => {
    actions().load({ ...EMPTY_PAYMENT, format: "bysquare", iban: SK });
    expect(draft().formatChosen).toBe(false);
    actions().load({ ...EMPTY_PAYMENT, format: "epc", iban: SK });
    expect(draft().formatChosen).toBe(true);
    actions().setIban(SK.replace("7541", "7541 "));
    expect(draft().data.format).toBe("epc");
  });

  test("a loaded payment without a valid IBAN follows the IBAN typed next", () => {
    actions().load({ ...EMPTY_PAYMENT, format: "bysquare", iban: "SK00" });
    expect(draft().formatChosen).toBe(false);
    actions().setIban(CZ);
    expect(draft().data.format).toBe("spayd");
  });
});
