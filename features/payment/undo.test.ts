import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import {
  customizerStore,
  replaceCustomizer,
} from "@/features/customizer/store";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { setMode, updateInvoice } from "@/features/invoice/invoice-draft";
import { profileStore } from "@/features/invoice/profile-store";
import { emptyDraft } from "./draft";
import { draftStore } from "./draft-store";
import { redo, startUndo, undo, undoStore, withoutUndo } from "./undo";

startUndo();

const draft = () => draftStore.getState().draft;
const actions = () => draftStore.getState().actions;
const design = () => customizerStore.getState().config;
const steps = () => {
  const { future, past } = undoStore.getState();
  return [past.length, future.length];
};

const START = new Date("2026-12-11T10:00:00Z").getTime();
let now = START;
/** Time passes, so the next change is a step of its own. */
function pause(ms = 2000): void {
  now += ms;
  setSystemTime(now);
}

const wasReady = [
  draftStore.getState().ready,
  customizerStore.getState().ready,
] as const;

beforeEach(() => {
  pause();
  draftStore.setState({
    draft: emptyDraft("bysquare", "EUR"),
    ready: true,
    touched: {},
  });
  customizerStore.setState({
    config: structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
    ready: true,
    templates: [],
  });
  profileStore.setState({ lastIssued: null, supplier: null });
  undoStore.setState({ future: [], past: [] });
  pause();
});
afterEach(() => {
  undoStore.setState({ future: [], past: [] });
});
afterAll(() => {
  setSystemTime();
  draftStore.setState({ ready: wasReady[0] });
  customizerStore.setState({
    config: structuredClone(DEFAULT_CUSTOMIZER_CONFIG),
    ready: wasReady[1],
  });
});

describe("steps", () => {
  test("typing in one field is one step, another field or a pause starts the next", () => {
    actions().setField("recipientName", "J");
    actions().setField("recipientName", "Ján");
    expect(steps()).toEqual([1, 0]);
    actions().setField("amount", 5);
    expect(steps()).toEqual([2, 0]);
    pause();
    actions().setField("amount", 50);
    expect(steps()).toEqual([3, 0]);
    undo();
    expect(draft().data.amount).toBe(5);
    undo();
    expect(draft().data).toMatchObject({ amount: 0, recipientName: "Ján" });
    undo();
    expect(draft().data.recipientName).toBe("");
    // Nothing left to undo.
    undo();
    expect(steps()).toEqual([0, 3]);
    redo();
    redo();
    redo();
    redo();
    expect(draft().data).toMatchObject({ amount: 50, recipientName: "Ján" });
  });

  test("a change after an undo drops what could be redone", () => {
    actions().setField("amount", 5);
    undo();
    pause();
    actions().setField("amount", 7);
    expect(steps()).toEqual([1, 0]);
    redo();
    expect(draft().data.amount).toBe(7);
  });

  test("a cleared form comes back whole", () => {
    actions().setField("amount", 5);
    const before = draft();
    pause();
    actions().clear();
    undo();
    expect(draft().id).toBe(before.id);
    expect(draft().data.amount).toBe(5);
  });

  test("payment and design share one history", () => {
    actions().setField("amount", 5);
    customizerStore.getState().actions.update({ centerText: "ZAPLAŤ" });
    undo();
    expect(design().centerText).toBe(DEFAULT_CUSTOMIZER_CONFIG.centerText);
    expect(draft().data.amount).toBe(5);
    undo();
    expect(draft().data.amount).toBe(0);
    redo();
    redo();
    expect(design().centerText).toBe("ZAPLAŤ");
  });

  test("only the last hundred are kept", () => {
    for (let amount = 1; amount <= 105; amount += 1) {
      pause();
      actions().setField("amount", amount);
    }
    expect(steps()).toEqual([100, 0]);
  });
});

describe("what is no step", () => {
  test("a change the user did not make", () => {
    withoutUndo(() => actions().setFormat("epc", false));
    expect(steps()).toEqual([0, 0]);
    pause();
    actions().setField("amount", 5);
    undo();
    // It is part of what undo goes back to.
    expect(draft().data.format).toBe("epc");
  });

  test("a change that throws still ends the exception for it", () => {
    expect(() =>
      withoutUndo(() => {
        throw new Error("stop");
      })
    ).toThrow("stop");
    actions().setField("amount", 5);
    expect(steps()).toEqual([1, 0]);
  });

  test("data that arrives while the page loads", () => {
    draftStore.setState({ ready: false });
    actions().setField("amount", 5);
    expect(steps()).toEqual([0, 0]);
  });

  test("a save to history, which undo does not take back either", () => {
    actions().setField("amount", 5);
    pause();
    actions().setField("amount", 6);
    actions().setSaved(draft().id, "entry", "print");
    expect(steps()).toEqual([2, 0]);
    undo();
    expect(draft()).toMatchObject({
      data: { amount: 5 },
      historyId: "entry",
      savedFingerprint: "print",
    });
  });

  test("a design from another tab: undo keeps it and only takes the payment back", () => {
    customizerStore.getState().actions.update({ centerText: "MOJE" });
    actions().setField("amount", 5);
    replaceCustomizer({
      config: { ...DEFAULT_CUSTOMIZER_CONFIG, centerText: "INÉ" },
      templates: [],
    });
    // The step that only changed the design is gone.
    expect(steps()).toEqual([1, 0]);
    undo();
    expect(draft().data.amount).toBe(0);
    expect(design().centerText).toBe("INÉ");
  });
});

describe("invoices", () => {
  test("a mode switch and each part of the invoice are steps", () => {
    setMode("invoice");
    const started = draft().invoice;
    updateInvoice((invoice) => ({ ...invoice, dueDays: 30 }));
    updateInvoice((invoice) => ({ ...invoice, currency: "CZK" }));
    expect(steps()).toEqual([3, 0]);
    undo();
    undo();
    expect(draft().invoice).toBe(started);
    undo();
    expect(draft().mode).toBeUndefined();
    redo();
    expect(draft().mode).toBe("invoice");
    expect(draft().invoice).toBe(started);
  });

  test("undoing a supplier's edit takes it back for the next invoice too", () => {
    setMode("invoice");
    const rename = (name: string) =>
      updateInvoice((invoice) => ({
        ...invoice,
        supplier: { ...invoice.supplier, name },
      }));
    rename("Webstudio");
    pause();
    rename("Webstudio s.r.o.");
    undo();
    expect(profileStore.getState().supplier?.name).toBe("Webstudio");
    redo();
    expect(profileStore.getState().supplier?.name).toBe("Webstudio s.r.o.");
  });
});
